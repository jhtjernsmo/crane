# Crane for AI agents: `crane-cli mcp`

`crane-cli mcp` is an [MCP](https://modelcontextprotocol.io) server. With it, an AI agent such as Claude Code, Cursor or Codex can start the services your API needs, run your `.http` checks and read why one failed, then fix the code and run them again. It never sees your secrets and cannot send them anywhere else.

```sh
claude mcp add crane -- crane-cli mcp
```

Other clients take the same command in their MCP settings:

```json
{ "mcpServers": { "crane": { "command": "crane-cli", "args": ["mcp"] } } }
```

`--envs FILE` reads environments from a file instead of the app's, as with `crane-cli run`. Secret values come from the system keyring, or from `CRANE_VAR_<name>` variables set in the client's server settings.

## Tools

| Tool | Does |
| --- | --- |
| `start_stack` | Starts the services in a `crane.toml` and waits until each is ready (Linux). Takes `folder` and an optional `env`. Calling it again restarts the stack. The stack stops when the agent closes the server. |
| `run_requests` | Runs a `.http` file, or every `.http` file in a folder in file order, and checks the answers. Takes `path`, an optional `env` and `bail`. Returns one line per request. |
| `get_failures` | For each request that failed in the last run: the status, each failed check, the first 600 characters of the answer, and the last 15 lines of each stack service's log. |

A run looks like this to the agent:

```text
PASS POST 200 01-login.http
FAIL POST 500 04-create-order.http
1 passed, 1 failed in Local.
Call get_failures to see why.
```

```text
FAIL 04-create-order.http (POST Create an order, status 500)
  failed check: status 201: got 500
  answer: {"error":"qty must be a number"}

Last lines of api's log:
  thread 'tokio-runtime-worker' panicked at src/orders.rs:41:10
```

## What keeps your secrets safe

- **Hidden in everything returned.** Secret values, `@save` values and `CRANE_VAR_` values show as `‹name hidden›` in results, check details, answer excerpts and container logs, as they do in the app.
- **Only sent to allowed hosts.** A request that carries a secret is only sent to the hosts its environment allows, and the same goes for every redirect. An agent that writes a `.http` file sending `{{token}}` to a server of its own gets "Not sent" instead. By default that is this computer only (`localhost`, `127.0.0.1`, `::1`). To allow more, add `secretHosts` to the environment in `environments.json`:

  ```json
  { "id": "test", "name": "Test", "secretHosts": ["api.test.example.com", "*.internal.example.com"], "vars": [] }
  ```

  The app keeps the list when you save, but cannot edit it yet. Requests without a secret are not limited by this list, only by your organisation's [policy](../SECURITY.md#for-organisations-the-policy-file).
- **No production.** Environments marked as production are refused by every tool, for reads too. There is no way for the agent to pass `--yes-production`.
- **The policy file still applies:** blocked hosts, no containers, and the rest.

## Limits

Be honest with yourself about what this does and does not do:

- **Masking finds values as they are.** A secret that comes back base64-encoded, hashed, split in parts or otherwise changed is not recognised and shows in full. Values shorter than 4 characters are not hidden at all.
- **Pass and fail can leak.** An agent that writes checks against an endpoint that echoes a secret can learn it piece by piece from which checks pass. The host lock keeps secrets on hosts you trust; it does not make them unknowable to an agent determined to find them.
- **This computer is allowed by default.** Any program listening on localhost can receive the secrets of an environment without `secretHosts`, including one the agent started itself. Set `secretHosts` to the exact hosts if that matters to you.
- **The agent has your files.** An agent with a shell can edit `environments.json`, add hosts to `secretHosts` or clear the production mark, run `crane-cli run --yes-production`, or read the keyring the way any program running as you can. These rules guard the MCP tools, not your machine. Use your agent's own permission settings to keep it away from those.
- **Container environments are readable.** Secrets given to a stack live in the containers' environment variables, where other programs running as your user can usually read them (from `/proc`).
- **Stacks need Linux.** On macOS and Windows `start_stack` says so; start the services another way and use `run_requests`.
- **The container engine is not a hardened sandbox** yet: no seccomp filter and no CPU or memory limits. Only run images you would run in rootless Docker or Podman. See [containers.md](containers.md).
