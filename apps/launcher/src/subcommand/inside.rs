use super::*;

pub(crate) fn run(arguments: Vec<OsString>, installation: Installation) -> Result {
  if installation.running()? {
    let mut command = installation.compose();

    command.arg("exec");

    if !io::stdin().is_terminal() || !io::stdout().is_terminal() {
      command.arg("-T");
    }

    return Err(
      command
        .args(["lab", "lab"])
        .args(arguments)
        .replace()
        .into(),
    );
  }

  match arguments.first().and_then(|name| name.to_str()) {
    Some("backups") => return Err(installation.outside().args(arguments).replace().into()),
    Some("doctor") => installation
      .compose()
      .args(["logs", "--no-log-prefix", "--tail", "20", "lab"])
      .guard()?,
    _ => {}
  }

  error::NotRunning.fail()
}
