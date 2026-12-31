use super::*;

pub(crate) trait CommandExt {
  fn describe(&self) -> String;
  fn guard(&mut self) -> Result<(), CommandError>;
  fn guard_input(&mut self, input: &str) -> Result<(), CommandError>;
  fn read(&mut self) -> Result<String, CommandError>;
  fn replace(&mut self) -> CommandError;
  fn silent(&mut self) -> &mut Self;
}

impl CommandExt for Command {
  fn describe(&self) -> String {
    [self.get_program()]
      .into_iter()
      .chain(self.get_args())
      .map(|word| word.display().to_string())
      .collect::<Vec<String>>()
      .join(" ")
  }

  fn guard(&mut self) -> Result<(), CommandError> {
    let command = self.describe();

    let status = self
      .status()
      .context(command_error::Spawn { command: &command })?;

    ensure! {
      status.success(),
      command_error::Status { command, status },
    }

    Ok(())
  }

  fn guard_input(&mut self, input: &str) -> Result<(), CommandError> {
    let command = self.describe();

    let mut child = self
      .stdin(Stdio::piped())
      .spawn()
      .context(command_error::Spawn { command: &command })?;

    let written = child.stdin.take().unwrap().write_all(input.as_bytes());

    let status = child
      .wait()
      .context(command_error::Spawn { command: &command })?;

    ensure! {
      status.success(),
      command_error::Status { command: &command, status },
    }

    match written {
      Err(err) if err.kind() == io::ErrorKind::BrokenPipe => Ok(()),
      result => result.context(command_error::Spawn { command }),
    }
  }

  fn read(&mut self) -> Result<String, CommandError> {
    let command = self.describe();

    let output = self
      .stderr(Stdio::inherit())
      .output()
      .context(command_error::Spawn { command: &command })?;

    ensure! {
      output.status.success(),
      command_error::Status { command, status: output.status },
    }

    let text = String::from_utf8(output.stdout).context(command_error::Decode { command })?;

    Ok(text.trim_end().into())
  }

  fn replace(&mut self) -> CommandError {
    let source = self.exec();

    CommandError::Spawn {
      command: self.describe(),
      source,
    }
  }

  fn silent(&mut self) -> &mut Self {
    self.stdout(Stdio::null()).stderr(Stdio::null())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn describe() {
    assert_eq!(
      Command::new("foo").args(["bar", "baz"]).describe(),
      "foo bar baz"
    );
  }

  #[test]
  fn guard() {
    assert_eq!(
      Command::new("false").guard().unwrap_err().to_string(),
      "`false` failed: exit status: 1",
    );
  }

  #[test]
  fn guard_input() {
    Command::new("grep")
      .args(["-q", "foo"])
      .guard_input("foo")
      .unwrap();
  }

  #[test]
  fn guard_input_unread() {
    Command::new("true")
      .guard_input(&"foo".repeat(1 << 20))
      .unwrap();
  }

  #[test]
  fn read() {
    assert_eq!(Command::new("echo").arg("foo").read().unwrap(), "foo");
  }
}
