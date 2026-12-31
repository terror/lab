use super::*;

pub(crate) struct Session {
  child: Option<Child>,
  pub(crate) cookie: String,
}

impl Session {
  pub(crate) fn is_here(&self) -> bool {
    self.child.is_some()
  }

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
      child: Some(child),
      cookie: cookie.trim_end().into(),
    })
  }

  pub(crate) fn saved(cookie: &str) -> Self {
    Self {
      child: None,
      cookie: cookie.into(),
    }
  }
}

impl Drop for Session {
  fn drop(&mut self) {
    if let Some(child) = &mut self.child {
      drop(child.stdin.take());
      child.wait().ok();
    }
  }
}
