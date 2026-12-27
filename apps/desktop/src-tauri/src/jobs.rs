use super::*;

#[derive(Clone, Default)]
pub(crate) struct Jobs(Arc<Mutex<BTreeMap<String, Pid>>>);

impl Jobs {
  const BACKGROUND_GRACE: Duration = Duration::from_millis(250);

  const POLL: Duration = Duration::from_millis(20);

  pub(crate) fn cancel(&self, id: &str) {
    if let Some(group) = self.running().get(id) {
      Self::kill(id, *group);
    }
  }

  pub(crate) fn cancel_all(&self) {
    for (id, group) in &*self.running() {
      Self::kill(id, *group);
    }
  }

  fn kill(id: &str, group: Pid) {
    if let Err(error) = kill_process_group(group, Signal::KILL) {
      eprintln!("error: failed to stop command `{id}`: {error}");
    }
  }

  fn running(&self) -> MutexGuard<'_, BTreeMap<String, Pid>> {
    self.0.lock().unwrap_or_else(PoisonError::into_inner)
  }

  pub(crate) fn start(&self, folder: &Utf8Path, id: &str, command: &str) -> ComputerResult<Job> {
    let mut running = self.running();

    let job = Job::spawn(folder, command)?;

    running.insert(id.into(), Pid::from_child(&job.child));

    Ok(job)
  }

  pub(crate) fn wait(
    &self,
    id: &str,
    job: Job,
    timeout: Duration,
    report: impl Fn(Progress) + Clone + Send + 'static,
  ) {
    let Job { child, output } = job;

    let closed = Arc::new(AtomicBool::new(false));

    let (drained, waiting) = mpsc::channel::<()>();

    thread::spawn({
      let closed = closed.clone();
      let report = report.clone();

      move || {
        Job::relay(output, |chunk| {
          if !closed.load(atomic::Ordering::Relaxed) {
            report(Progress::Output(chunk));
          }
        });

        drop(drained);
      }
    });

    let code = self.wait_for_exit(id, child, timeout);

    let _ = waiting.recv_timeout(Self::BACKGROUND_GRACE);

    closed.store(true, atomic::Ordering::Relaxed);

    report(Progress::ExitCode(code));
  }

  fn wait_for_exit(&self, id: &str, mut child: Child, timeout: Duration) -> i32 {
    let deadline = Instant::now() + timeout;

    loop {
      let mut running = self.running();

      match child.try_wait() {
        Err(error) => {
          eprintln!("error: failed to wait for command `{id}`: {error}");
          running.remove(id);
          return 1;
        }
        Ok(None) => {}
        Ok(Some(status)) => {
          running.remove(id);
          return Job::exit_code(status);
        }
      }

      drop(running);

      if Instant::now() > deadline {
        self.cancel(id);
      }

      thread::sleep(Self::POLL);
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn output_and_exit_code_are_reported() {
    #[track_caller]
    fn case(command: &str, timeout: u64, expected_output: &str, expected_code: i32) {
      let (_tempdir, root) = tempdir();

      let jobs = Jobs::default();

      let job = jobs.start(&root, "foo", command).unwrap();

      let (sender, receiver) = mpsc::channel();

      jobs.wait(
        "foo",
        job,
        Duration::from_millis(timeout),
        move |progress| {
          let _ = sender.send(progress);
        },
      );

      assert!(jobs.running().is_empty());

      let mut output = Vec::new();

      let code = loop {
        match receiver.recv().unwrap() {
          Progress::ExitCode(code) => break code,
          Progress::Output(Base64(chunk)) => output.extend(chunk),
        }
      };

      assert_eq!(String::from_utf8(output).unwrap(), expected_output);
      assert_eq!(code, expected_code);
    }

    case("echo foo; echo bar >&2; exit 3", 60_000, "foo\nbar\n", 3);
    case("echo foo; sleep 60 &", 60_000, "foo\n", 0);
    case("sleep 60 | cat", 0, "", 137);
  }
}
