//! `crane-cli mcp`: a small MCP server (JSON-RPC 2.0 over stdio, one message
//! per line) so an AI agent can start a stack, run requests and find out why
//! something failed, without seeing a secret or touching production.
//!
//! - Secrets are hidden in everything returned, the same way the app and
//!   `crane-cli run` hide them.
//! - A request that carries a secret is only sent to the hosts its
//!   environment allows (`secretHosts`, or this computer when it has none),
//!   redirects included.
//! - Production environments are refused outright. There is no way to pass
//!   `--yes-production` from here.
//!
//! Nothing may be printed to stdout except replies: notes go to stderr.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use crane_core::SendOptions;
use crane_core::env::{Environment, SecretStore};
use crane_core::policy::Policy;
use crane_core::runner::{Outcome, Report, RunOptions, request_paths, run};
use crane_core::vars::mask;
use serde_json::{Value, json};

/// Versions of the protocol this server speaks, newest first.
const PROTOCOL_VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// Log lines per service in `get_failures`.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
const LOG_LINES: usize = 15;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
const LOG_BYTES: u64 = 16 * 1024;

const INSTRUCTIONS: &str = "Crane runs the user's API tests: .http files with @expect checks, and the services in a crane.toml. \
Loop: start_stack (if the API needs services), run_requests on a file or folder, then get_failures to see the status, \
the failed check, the start of the answer and the services' last log lines. Fix the code or the request and run again. \
Secrets show as ‹name hidden›; you cannot read them, and a request that carries one is only sent to the hosts its \
environment allows. Production environments are refused: do not try to work around that.";

/// A run, kept for `get_failures`, with the secret values to hide in it.
struct LastRun {
    report: Report,
    secrets: Vec<(String, String)>,
}

#[cfg(target_os = "linux")]
type Stack = (crane_box::engine::Engine, crane_box::stack::run::RunningStack);

pub struct Server {
    envs: Option<PathBuf>,
    store: Box<dyn SecretStore>,
    /// `CRANE_VAR_` values from the agent's configuration; secrets.
    vars: Vec<(String, String)>,
    policy: Arc<Policy>,
    last: Option<LastRun>,
    #[cfg(target_os = "linux")]
    stack: Option<Stack>,
    /// Secret values the running stack was given, to hide in its logs.
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    stack_secrets: Vec<(String, String)>,
}

/// Serves requests until stdin closes, then stops a stack it started.
pub fn serve(envs: Option<PathBuf>) -> Result<(), String> {
    let runtime = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    let policy = Policy::load_system();
    if let Some(problem) = &policy.problem {
        eprintln!("crane-cli mcp: {problem} The strictest rules apply.");
    }
    let mut server = Server::new(envs, super::store(), super::vars_from_env(), Arc::new(policy));
    let mut stdout = std::io::stdout().lock();
    let mut result = Ok(());
    for line in std::io::stdin().lock().lines() {
        let line = match line {
            Ok(l) => l,
            Err(e) => {
                result = Err(e.to_string());
                break;
            }
        };
        if line.trim().is_empty() {
            continue;
        }
        if let Some(reply) = runtime.block_on(server.handle(&line))
            && let Err(e) = writeln!(stdout, "{reply}").and_then(|()| stdout.flush())
        {
            result = Err(e.to_string());
            break;
        }
    }
    runtime.block_on(server.stop_stack());
    result
}

impl Server {
    pub fn new(envs: Option<PathBuf>, store: Box<dyn SecretStore>, vars: Vec<(String, String)>, policy: Arc<Policy>) -> Self {
        Self {
            envs,
            store,
            vars,
            policy,
            last: None,
            #[cfg(target_os = "linux")]
            stack: None,
            stack_secrets: Vec::new(),
        }
    }

    /// Handles one JSON-RPC message; the reply, or `None` for notifications.
    pub async fn handle(&mut self, line: &str) -> Option<Value> {
        let msg: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(e) => return Some(error_reply(Value::Null, -32700, &format!("parse error: {e}"))),
        };
        let id = msg.get("id").cloned()?;
        let params = msg.get("params").cloned().unwrap_or_else(|| json!({}));
        let result = match msg.get("method").and_then(Value::as_str).unwrap_or("") {
            "initialize" => initialize(&params),
            "ping" => json!({}),
            "tools/list" => json!({ "tools": tools() }),
            "tools/call" => self.call(&params).await,
            other => return Some(error_reply(id, -32601, &format!("method not found: {other}"))),
        };
        Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
    }

    async fn call(&mut self, params: &Value) -> Value {
        let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
        let result = match params.get("name").and_then(Value::as_str).unwrap_or("") {
            "start_stack" => self.start_stack(&args).await,
            "run_requests" => self.run_requests(&args).await,
            "get_failures" => self.get_failures(),
            other => Err(format!("There is no tool called {other}.")),
        };
        let (text, is_error) = match result {
            Ok(t) => (t, false),
            Err(e) => (e, true),
        };
        json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
    }

    /// The environment named in `args`, if any. Production is refused here,
    /// before anything is read from the keyring or sent.
    fn env(&self, args: &Value) -> Result<Option<Environment>, String> {
        let Some(wanted) = args.get("env").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) else { return Ok(None) };
        let env = super::find_env(self.envs.as_deref(), wanted.trim())?;
        if env.production {
            return Err(format!(
                "{} is a production environment. Crane does not run requests or stacks against production for an agent. Use a local or test environment.",
                env.name
            ));
        }
        Ok(Some(env))
    }

    /// Every secret value this server could put in an answer: the
    /// environment's secrets and the `CRANE_VAR_` values.
    fn known_secrets(&self, env: Option<&Environment>) -> Vec<(String, String)> {
        let mut out = self.vars.clone();
        if let Some(e) = env {
            for v in e.vars.iter().filter(|v| v.secret) {
                if let Ok(Some(value)) = self.store.get(&e.id, &v.name) {
                    out.push((v.name.clone(), value));
                }
            }
        }
        out
    }

    async fn run_requests(&mut self, args: &Value) -> Result<String, String> {
        let path = args.get("path").and_then(Value::as_str).filter(|p| !p.trim().is_empty()).ok_or("run_requests needs a path: a .http file or a folder.")?;
        let env = self.env(args)?;
        let (col, single) = super::target(Path::new(path))?;
        let paths = match single {
            Some(p) => vec![p],
            None => request_paths(&col.tree().map_err(|e| e.to_string())?),
        };
        if paths.is_empty() {
            return Err(format!("There are no .http files in {path}."));
        }
        let secrets = self.known_secrets(env.as_ref());
        let env_name = env.as_ref().map(|e| e.name.clone());
        let opts = RunOptions {
            env,
            store: self.store.as_ref(),
            vars: self.vars.clone(),
            send: SendOptions { timeout: REQUEST_TIMEOUT, policy: Arc::clone(&self.policy), ..SendOptions::default() },
            bail: args.get("bail").and_then(Value::as_bool).unwrap_or(false),
            lock_secrets: true,
        };
        let report = run(&col, &paths, opts, |_| {}).await;
        let text = mask(&summary(&report, env_name.as_deref()), &secrets);
        self.last = Some(LastRun { report, secrets });
        Ok(text)
    }

    fn get_failures(&self) -> Result<String, String> {
        let last = self.last.as_ref().ok_or("Nothing has run yet. Call run_requests first.")?;
        let failed: Vec<&Outcome> = last.report.outcomes.iter().filter(|o| !o.passed).collect();
        if failed.is_empty() {
            return Ok("Nothing failed in the last run.".into());
        }
        let mut out: Vec<String> = failed.iter().map(|o| describe(o)).collect();
        out.extend(self.stack_logs());
        let mut secrets = last.secrets.clone();
        secrets.extend(self.stack_secrets.iter().cloned());
        Ok(mask(&out.join("\n\n"), &secrets))
    }

    #[cfg(not(target_os = "linux"))]
    async fn start_stack(&mut self, args: &Value) -> Result<String, String> {
        self.env(args)?;
        Err("Stacks need Linux: Crane's container engine runs in Linux namespaces. Start the services another way and use run_requests.".into())
    }

    #[cfg(target_os = "linux")]
    async fn start_stack(&mut self, args: &Value) -> Result<String, String> {
        let env = self.env(args)?;
        if !self.policy.containers {
            return Err(self.policy.refusal("Running containers"));
        }
        let folder = args.get("folder").and_then(Value::as_str).filter(|p| !p.trim().is_empty()).ok_or("start_stack needs the folder with crane.toml.")?;
        self.stop_stack().await;
        let secrets = self.known_secrets(env.as_ref());
        let started = super::start_stack(Path::new(folder), env.as_ref(), &self.vars, self.store.as_ref(), &|line| eprintln!("crane-cli mcp: {line}")).await;
        let (engine, running) = started.map_err(|e| mask(&e, &secrets))?;
        let lines: Vec<String> = running
            .services
            .iter()
            .map(|s| {
                let ports: Vec<String> = s.ports.iter().map(|p| format!("127.0.0.1:{}", p.host)).collect();
                if ports.is_empty() {
                    format!("{} is ready ({})", s.name, s.image)
                } else {
                    format!("{} is ready ({}) on {}", s.name, s.image, ports.join(", "))
                }
            })
            .collect();
        self.stack = Some((engine, running));
        self.stack_secrets = secrets;
        Ok(lines.join("\n"))
    }

    #[cfg(target_os = "linux")]
    fn stack_logs(&self) -> Vec<String> {
        let Some((engine, running)) = &self.stack else { return vec![] };
        running
            .services
            .iter()
            .filter_map(|s| {
                let log = engine.log_tail(&running.name, &s.name, LOG_BYTES);
                let lines: Vec<&str> = log.lines().collect();
                let tail = &lines[lines.len().saturating_sub(LOG_LINES)..];
                (!tail.is_empty()).then(|| format!("Last lines of {}'s log:\n{}", s.name, tail.iter().map(|l| format!("  {l}")).collect::<Vec<_>>().join("\n")))
            })
            .collect()
    }

    #[cfg(not(target_os = "linux"))]
    fn stack_logs(&self) -> Vec<String> {
        vec![]
    }

    #[cfg(target_os = "linux")]
    pub async fn stop_stack(&mut self) {
        if let Some((engine, running)) = self.stack.take() {
            let _ = crane_box::stack::run::down(&engine, running).await;
        }
        self.stack_secrets.clear();
    }

    #[cfg(not(target_os = "linux"))]
    pub async fn stop_stack(&mut self) {}
}

fn error_reply(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

fn initialize(params: &Value) -> Value {
    let asked = params.get("protocolVersion").and_then(Value::as_str).unwrap_or_default();
    let version = PROTOCOL_VERSIONS.iter().find(|v| **v == asked).unwrap_or(&PROTOCOL_VERSIONS[0]);
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": {} },
        "serverInfo": { "name": "crane", "version": env!("CARGO_PKG_VERSION") },
        "instructions": INSTRUCTIONS
    })
}

fn tools() -> Value {
    let env = json!({ "type": "string", "description": "Environment name or id, for {{variables}}. Production environments are refused." });
    json!([
        {
            "name": "start_stack",
            "description": "Start the services in a crane.toml and wait until each is ready (Linux only). Stops a stack this server started earlier first, so call it again after changing an image.",
            "inputSchema": {
                "type": "object",
                "properties": { "folder": { "type": "string", "description": "The folder with crane.toml, usually the collection folder." }, "env": env },
                "required": ["folder"]
            },
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": true, "openWorldHint": true }
        },
        {
            "name": "run_requests",
            "description": "Send the requests in a .http file, or every .http file in a folder in file order, and check the answers against their @expect lines. Returns one line per request; call get_failures to see why one failed.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "A .http file or a folder of them." },
                    "env": env,
                    "bail": { "type": "boolean", "description": "Stop at the first failure." }
                },
                "required": ["path"]
            },
            "annotations": { "readOnlyHint": false, "destructiveHint": true, "idempotentHint": false, "openWorldHint": true }
        },
        {
            "name": "get_failures",
            "description": "Why requests failed in the last run_requests: the status, each failed check, the start of the answer, and the last lines of each stack service's log.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
        }
    ])
}

/// One line per request, then the totals.
fn summary(r: &Report, env: Option<&str>) -> String {
    let mut lines: Vec<String> = r
        .outcomes
        .iter()
        .map(|o| {
            let status = o.status.map_or_else(|| "---".to_string(), |s| s.to_string());
            format!("{} {} {status} {}", if o.passed { "PASS" } else { "FAIL" }, o.method, o.path)
        })
        .collect();
    let env = env.map(|e| format!(" in {e}")).unwrap_or_default();
    lines.push(format!("{} passed, {} failed{env}.", r.passed(), r.failed()));
    if r.failed() > 0 {
        lines.push("Call get_failures to see why.".into());
    }
    lines.join("\n")
}

/// What went wrong with one request.
fn describe(o: &Outcome) -> String {
    let status = o.status.map_or_else(|| "no answer".to_string(), |s| format!("status {s}"));
    let mut lines = vec![format!("FAIL {} ({} {}, {status})", o.path, o.method, o.name)];
    if let Some(e) = &o.error {
        lines.push(format!("  error: {e}"));
    }
    for c in o.checks.iter().filter(|c| !c.passed) {
        let detail = c.detail.as_deref().map(|d| format!(": {d}")).unwrap_or_default();
        lines.push(format!("  failed check: {}{detail}", c.check));
    }
    if o.checks.is_empty() && o.error.is_none() {
        lines.push("  no checks, and the status is 400 or higher".into());
    }
    if let Some(body) = &o.excerpt {
        lines.push(format!("  answer: {body}"));
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crane_core::env::MemorySecrets;
    use std::io::{BufReader, Read};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const TOKEN: &str = "tk-mcp-secret-42";

    /// Answers every request with 200 and the request itself as the body.
    fn echo_server() -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let hits = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&hits);
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                counted.fetch_add(1, Ordering::SeqCst);
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut head = String::new();
                let mut length = 0;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 {
                        break;
                    }
                    if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                        length = v.trim().parse().unwrap_or(0);
                    }
                    head.push_str(&line);
                    if line == "\r\n" {
                        break;
                    }
                }
                let mut body = vec![0; length];
                let _ = reader.read_exact(&mut body);
                let mut s = stream;
                let _ = write!(s, "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{head}", head.len());
            }
        });
        (format!("http://127.0.0.1:{}", addr.port()), hits)
    }

    struct Fixture {
        dir: tempfile::TempDir,
        server: Server,
    }

    /// Environments Local (`base`), Remote (a host that is not this
    /// computer) and Prod (production), each with the secret `token`.
    fn fixture(base: &str) -> Fixture {
        let dir = tempfile::tempdir().unwrap();
        let env = |id: &str, name: &str, base: &str, production: bool| {
            json!({ "id": id, "name": name, "production": production,
                    "vars": [{ "name": "base", "value": base }, { "name": "token", "secret": true }] })
        };
        let file = json!({ "environments": [
            env("local", "Local", base, false),
            env("remote", "Remote", "http://crane-mcp.invalid", false),
            env("prod", "Prod", base, true),
        ]});
        std::fs::write(dir.path().join("environments.json"), file.to_string()).unwrap();
        let api = dir.path().join("api");
        std::fs::create_dir(&api).unwrap();
        std::fs::write(api.join("me.http"), "# @name Who am I\n# @expect status 201\nGET {{base}}/me\nAuthorization: Bearer {{token}}\n").unwrap();
        let store = MemorySecrets::default();
        for id in ["local", "remote", "prod"] {
            store.set(id, "token", TOKEN).unwrap();
        }
        let server = Server::new(Some(dir.path().join("environments.json")), Box::new(store), vec![], Arc::new(Policy::default()));
        Fixture { dir, server }
    }

    async fn call(server: &mut Server, name: &str, args: Value) -> (String, bool) {
        let msg = json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": name, "arguments": args } });
        let reply = server.handle(&msg.to_string()).await.unwrap();
        let result = &reply["result"];
        (result["content"][0]["text"].as_str().unwrap().to_string(), result["isError"].as_bool().unwrap())
    }

    #[tokio::test]
    async fn speaks_the_protocol() {
        let mut f = fixture("http://127.0.0.1:1");
        let init = f.server.handle(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}"#).await.unwrap();
        assert_eq!(init["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(init["result"]["serverInfo"]["name"], "crane");
        let odd = f.server.handle(r#"{"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"1999-01-01"}}"#).await.unwrap();
        assert_eq!(odd["result"]["protocolVersion"], PROTOCOL_VERSIONS[0]);
        assert!(f.server.handle(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#).await.is_none());
        assert_eq!(f.server.handle("not json").await.unwrap()["error"]["code"], -32700);
        assert_eq!(f.server.handle(r#"{"jsonrpc":"2.0","id":3,"method":"nope"}"#).await.unwrap()["error"]["code"], -32601);
    }

    #[tokio::test]
    async fn offers_three_tools_and_no_way_into_production() {
        let mut f = fixture("http://127.0.0.1:1");
        let list = f.server.handle(r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#).await.unwrap();
        let tools = list["result"]["tools"].as_array().unwrap();
        let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["start_stack", "run_requests", "get_failures"]);
        let text = list.to_string();
        assert!(!text.contains("yes_production") && !text.contains("yes-production") && !text.contains("confirm"), "{text}");
    }

    #[tokio::test]
    async fn refuses_production_before_sending_anything() {
        let (base, hits) = echo_server();
        let mut f = fixture(&base);
        let path = f.dir.path().join("api").display().to_string();
        let (text, is_error) = call(&mut f.server, "run_requests", json!({ "path": path, "env": "Prod" })).await;
        assert!(is_error && text.contains("Prod is a production environment"), "{text}");
        let (text, is_error) = call(&mut f.server, "start_stack", json!({ "folder": path, "env": "prod" })).await;
        assert!(is_error && text.contains("production"), "{text}");
        assert_eq!(hits.load(Ordering::SeqCst), 0, "nothing reached the server");
        let (text, _) = call(&mut f.server, "get_failures", json!({})).await;
        assert!(text.contains("Nothing has run yet"), "{text}");
    }

    #[tokio::test]
    async fn hides_secrets_in_what_failed() {
        let (base, hits) = echo_server();
        let mut f = fixture(&base);
        let path = f.dir.path().join("api").display().to_string();
        let (text, is_error) = call(&mut f.server, "run_requests", json!({ "path": path, "env": "Local" })).await;
        assert!(!is_error, "{text}");
        assert!(text.contains("FAIL GET 200 me.http") && text.contains("0 passed, 1 failed in Local"), "{text}");
        assert_eq!(hits.load(Ordering::SeqCst), 1);

        let (text, is_error) = call(&mut f.server, "get_failures", json!({})).await;
        assert!(!is_error);
        assert!(text.contains("failed check: status 201: got 200"), "{text}");
        assert!(text.contains("answer: GET /me HTTP/1.1"), "{text}");
        assert!(text.contains("Bearer ‹token hidden›"), "the server echoed the token: {text}");
        assert!(!text.contains(TOKEN), "{text}");
    }

    #[tokio::test]
    async fn keeps_secrets_to_their_hosts() {
        let mut f = fixture("http://127.0.0.1:1");
        let path = f.dir.path().join("api").join("me.http").display().to_string();
        let (text, _) = call(&mut f.server, "run_requests", json!({ "path": path, "env": "Remote" })).await;
        assert!(text.contains("FAIL GET --- me.http"), "{text}");
        let (text, _) = call(&mut f.server, "get_failures", json!({})).await;
        assert!(text.contains("error: Not sent: this request carries a secret, and crane-mcp.invalid"), "{text}");
    }
}
