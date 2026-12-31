use super::*;

pub(crate) struct Session {
  child: Child,
  pub(crate) cookie: String,
}

impl Session {
  pub(crate) fn open(installation: &Installation) -> Result<Self> {
    let mut command = installation.inside();

    command
      .arg("session")
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::piped());

    let mut child = command.spawn().context(command_error::Spawn {
      command: command.describe(),
    })?;

    let mut cookie = String::new();

    BufReader::new(child.stdout.take().unwrap())
      .read_line(&mut cookie)
      .context(error::ServerRead)?;

    if cookie.is_empty() {
      let output = child.wait_with_output().context(error::ServerRead)?;

      return Err(Error::server(output.stderr));
    }

    Ok(Self {
      child,
      cookie: cookie.trim_end().into(),
    })
  }
}

impl Drop for Session {
  fn drop(&mut self) {
    drop(self.child.stdin.take());
    self.child.wait().ok();
  }
}
