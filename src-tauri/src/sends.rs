//! The requests that are on their way, so the UI can cancel one.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Mutex, MutexGuard};

use tokio::sync::oneshot;

#[derive(Default)]
pub struct Sends {
    running: Mutex<HashMap<u64, oneshot::Sender<()>>>,
}

impl Sends {
    /// Runs `work` until it is done, or until `cancel(id)`, which gives `None`.
    /// A cancelled request is dropped, and that closes its connection.
    pub async fn run<T>(&self, id: u64, work: impl Future<Output = T>) -> Option<T> {
        let (stop, stopped) = oneshot::channel();
        self.running().insert(id, stop);
        let done = tokio::select! {
            out = work => Some(out),
            _ = stopped => None,
        };
        self.running().remove(&id);
        done
    }

    /// Does nothing when the request is already done.
    pub fn cancel(&self, id: u64) {
        if let Some(stop) = self.running().remove(&id) {
            let _ = stop.send(());
        }
    }

    fn running(&self) -> MutexGuard<'_, HashMap<u64, oneshot::Sender<()>>> {
        self.running.lock().expect("sends lock")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[tokio::test]
    async fn gives_the_answer_and_forgets_the_send() {
        let sends = Sends::default();
        assert_eq!(sends.run(1, async { 42 }).await, Some(42));
        assert!(sends.running().is_empty());
    }

    #[tokio::test]
    async fn cancel_stops_only_the_asked_send() {
        let sends = Sends::default();
        let slow = async {
            tokio::time::sleep(Duration::from_secs(60)).await;
            "slow"
        };
        let quick = async {
            tokio::time::sleep(Duration::from_millis(50)).await;
            "quick"
        };
        let (first, second, ()) = tokio::join!(sends.run(1, slow), sends.run(2, quick), async {
            tokio::task::yield_now().await;
            sends.cancel(1);
        });
        assert_eq!((first, second), (None, Some("quick")));
        assert!(sends.running().is_empty());
    }

    #[tokio::test]
    async fn cancel_closes_the_connection() {
        use tokio::io::AsyncReadExt;
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/slow", server.local_addr().unwrap());
        let sends = Sends::default();
        let spec = crane_core::RequestSpec { method: "GET".into(), url, headers: vec![], body: None };
        let opts = crane_core::SendOptions::default();
        let never_answers = async {
            let (mut conn, _) = server.accept().await.unwrap();
            assert!(conn.read(&mut [0; 4096]).await.unwrap() > 0);
            sends.cancel(1);
            tokio::time::timeout(Duration::from_secs(5), conn.read(&mut [0; 16])).await
        };
        let (answer, after) = tokio::join!(sends.run(1, crane_core::send(&spec, &opts)), never_answers);
        assert!(answer.is_none());
        assert!(matches!(after, Ok(Ok(0) | Err(_))), "the connection stayed open");
    }

    #[tokio::test]
    async fn cancelling_a_finished_send_does_nothing() {
        let sends = Sends::default();
        sends.run(1, async {}).await;
        sends.cancel(1);
        assert_eq!(sends.run(2, async { "next" }).await, Some("next"));
    }
}
