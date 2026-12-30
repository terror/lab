use {
  super::*,
  tauri::async_runtime::{self, Receiver, Sender, channel},
};

#[derive(Default)]
pub(crate) struct Prompts {
  requests: Requests,
  turn: async_runtime::Mutex<()>,
}

impl Prompts {
  async fn answer(
    &self,
    window: &WebviewWindow,
    prompt: Prompt,
    sender: Sender<bool>,
    receiver: &mut Receiver<bool>,
  ) -> ComputerResult<bool> {
    let _turn = self.turn.lock().await;

    if let Ok(allowed) = receiver.try_recv() {
      return Ok(allowed);
    }

    window.run_on_main_thread({
      let window = window.clone();

      move || prompt.show(&window, sender)
    })?;

    let allowed = receiver.recv().await.unwrap_or_default();

    window.run_on_main_thread(Prompt::dismiss)?;

    Ok(allowed)
  }

  pub(crate) async fn ask(
    &self,
    id: &str,
    window: &WebviewWindow,
    prompt: Prompt,
  ) -> ComputerResult<bool> {
    let (sender, mut receiver) = self.wait(id);

    let allowed = self.answer(window, prompt, sender, &mut receiver).await;

    let approved = self.requests.answer(id, matches!(allowed, Ok(true)));

    allowed.map(|_allowed| approved)
  }

  pub(crate) fn new(requests: Requests) -> Self {
    Self {
      requests,
      turn: async_runtime::Mutex::default(),
    }
  }

  fn wait(&self, id: &str) -> (Sender<bool>, Receiver<bool>) {
    let (sender, receiver) = channel(1);

    self.requests.ask(id, sender.clone());

    (sender, receiver)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn cancelled_prompts_are_declined() {
    let prompts = Prompts::default();

    let (_foo, mut foo) = prompts.wait("foo");
    let (_bar, mut bar) = prompts.wait("bar");

    prompts.requests.cancel("foo");
    prompts.requests.cancel("baz");

    let (_baz, mut baz) = prompts.wait("baz");

    assert_eq!(foo.try_recv(), Ok(false));
    assert_eq!(baz.try_recv(), Ok(false));
    assert!(bar.try_recv().is_err());

    prompts.requests.cancel_all();

    assert_eq!(bar.try_recv(), Ok(false));
  }
}
