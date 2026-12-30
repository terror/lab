use {super::*, tauri::async_runtime::Sender};

#[derive(Clone, Default)]
pub(crate) struct Requests(Arc<Mutex<BTreeMap<String, Work>>>);

impl Requests {
  pub(crate) fn answer(&self, id: &str, allowed: bool) -> bool {
    let mut work = self.work();

    let approved = matches!(work.remove(id), Some(Work::Asking(_))) && allowed;

    if approved {
      work.insert(id.into(), Work::Approved);
    }

    approved
  }

  pub(crate) fn approve(&self, id: &str) {
    self.work().entry(id.into()).or_insert(Work::Approved);
  }

  pub(crate) fn ask(&self, id: &str, sender: Sender<bool>) {
    let mut work = self.work();

    if let Some(Work::Cancelled) = work.get(id) {
      let _ = sender.try_send(false);
    } else {
      work.insert(id.into(), Work::Asking(sender));
    }
  }

  pub(crate) fn cancel(&self, id: &str) {
    self
      .work()
      .entry(id.into())
      .or_insert(Work::Cancelled)
      .cancel(id);
  }

  pub(crate) fn cancel_all(&self) {
    let mut work = self.work();

    work.retain(|_id, work| !matches!(work, Work::Cancelled));

    for (id, work) in &mut *work {
      work.cancel(id);
    }
  }

  pub(crate) fn claim(&self, id: &str) -> ComputerResult {
    ensure! {
      matches!(self.work().remove(id), Some(Work::Approved)),
      computer_error::Declined,
    }

    Ok(())
  }

  pub(crate) fn start(
    &self,
    id: &str,
    spawn: impl FnOnce() -> ComputerResult<Job>,
  ) -> ComputerResult<Job> {
    let mut work = self.work();

    ensure! {
      matches!(work.remove(id), Some(Work::Approved)),
      computer_error::Declined,
    }

    let job = spawn()?;

    work.insert(id.into(), Work::Running(Pid::from_child(&job.child)));

    Ok(job)
  }

  pub(crate) fn work(&self) -> MutexGuard<'_, BTreeMap<String, Work>> {
    self.0.lock().unwrap_or_else(PoisonError::into_inner)
  }
}

#[cfg(test)]
mod tests {
  use {super::*, tauri::async_runtime::channel};

  #[test]
  fn cancelled_requests_never_start() {
    #[track_caller]
    fn case(prepare: impl FnOnce(&Requests), expected: bool) {
      let requests = Requests::default();

      prepare(&requests);

      assert_eq!(requests.claim("foo").is_ok(), expected);
    }

    case(|_requests| {}, false);
    case(|requests| requests.approve("foo"), true);

    case(
      |requests| {
        requests.cancel("foo");
        requests.approve("foo");
      },
      false,
    );

    case(
      |requests| {
        requests.approve("foo");
        requests.cancel_all();
      },
      false,
    );

    case(
      |requests| {
        requests.ask("foo", channel(1).0);
        requests.answer("foo", true);
      },
      true,
    );

    case(
      |requests| {
        requests.ask("foo", channel(1).0);
        requests.cancel("foo");
        requests.answer("foo", true);
      },
      false,
    );

    case(
      |requests| {
        requests.ask("foo", channel(1).0);
        requests.answer("foo", true);
        requests.cancel("foo");
      },
      false,
    );
  }
}
