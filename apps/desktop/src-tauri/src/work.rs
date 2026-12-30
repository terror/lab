use {super::*, tauri::async_runtime::Sender};

pub(crate) enum Work {
  Approved,
  Asking(Sender<bool>),
  Cancelled,
  Running(Pid),
}

impl Work {
  pub(crate) fn cancel(&mut self, id: &str) {
    match self {
      Self::Approved => *self = Self::Cancelled,
      Self::Asking(sender) => {
        let _ = sender.try_send(false);

        *self = Self::Cancelled;
      }
      Self::Cancelled => {}
      Self::Running(group) => {
        if let Err(error) = kill_process_group(*group, Signal::KILL) {
          eprintln!("error: failed to stop command `{id}`: {error}");
        }
      }
    }
  }
}
