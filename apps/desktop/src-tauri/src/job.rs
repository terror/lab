use super::*;

pub(crate) struct Job {
  pub(crate) child: Child,
  pub(crate) output: PipeReader,
}

impl Job {
  const CHUNK_BYTES: usize = 64 * 1024;

  const OUTPUT_BYTES: usize = 5_000_000;

  pub(crate) fn exit_code(status: ExitStatus) -> i32 {
    status
      .code()
      .or_else(|| status.signal().map(|signal| 128 + signal))
      .unwrap_or(1)
  }

  pub(crate) fn relay(mut output: impl Read, report: impl Fn(Base64)) {
    let mut buffer = vec![0; Self::CHUNK_BYTES];

    let mut remaining = Self::OUTPUT_BYTES;

    loop {
      let length = match output.read(&mut buffer) {
        Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
        Err(_) | Ok(0) => return,
        Ok(length) => length.min(remaining),
      };

      if length > 0 {
        report(Base64(buffer[..length].into()));
        remaining -= length;
      }
    }
  }

  pub(crate) fn spawn(folder: &Utf8Path, command: &str) -> ComputerResult<Self> {
    let (output, writer) = io::pipe().context(computer_error::Run)?;

    let child = process::Command::new("/bin/zsh")
      .arg("-lc")
      .arg(command)
      .current_dir(folder)
      .process_group(0)
      .stdin(Stdio::null())
      .stdout(writer.try_clone().context(computer_error::Run)?)
      .stderr(writer)
      .spawn()
      .context(computer_error::Run)?;

    Ok(Self { child, output })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn relay_stops_at_the_limit() {
    let sent = Mutex::new(0);

    Job::relay(
      io::repeat(0).take(Job::OUTPUT_BYTES as u64 * 2),
      |Base64(chunk)| *sent.lock().unwrap() += chunk.len(),
    );

    assert_eq!(*sent.lock().unwrap(), Job::OUTPUT_BYTES);
  }
}
