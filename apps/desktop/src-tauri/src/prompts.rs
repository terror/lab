use {
  super::*,
  tauri::async_runtime::{self, Receiver, Sender, channel},
};

#[derive(Default)]
pub(crate) struct Prompts {
  cancelled: Mutex<BTreeSet<String>>,
  turn: async_runtime::Mutex<()>,
  waiting: Mutex<BTreeMap<String, Sender<bool>>>,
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

    self.waiting().remove(id);

    allowed
  }

  pub(crate) fn cancel(&self, id: &str) {
    let waiting = self.waiting();

    if let Some(sender) = waiting.get(id) {
      let _ = sender.try_send(false);
    } else {
      self.cancelled().insert(id.into());
    }
  }

  pub(crate) fn cancel_all(&self) {
    self.cancelled().clear();

    for sender in self.waiting().values() {
      let _ = sender.try_send(false);
    }
  }

  fn cancelled(&self) -> MutexGuard<'_, BTreeSet<String>> {
    self
      .cancelled
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
  }

  fn wait(&self, id: &str) -> (Sender<bool>, Receiver<bool>) {
    let (sender, receiver) = channel(1);

    let mut waiting = self.waiting();

    waiting.insert(id.into(), sender.clone());

    if self.cancelled().remove(id) {
      let _ = sender.try_send(false);
    }

    (sender, receiver)
  }

  fn waiting(&self) -> MutexGuard<'_, BTreeMap<String, Sender<bool>>> {
    self.waiting.lock().unwrap_or_else(PoisonError::into_inner)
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

    prompts.cancel("foo");
    prompts.cancel("baz");

    let (_baz, mut baz) = prompts.wait("baz");

    assert_eq!(foo.try_recv(), Ok(false));
    assert_eq!(baz.try_recv(), Ok(false));
    assert!(bar.try_recv().is_err());

    prompts.cancel_all();

    assert_eq!(bar.try_recv(), Ok(false));
  }
}
