use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  Err(
    installation
      .compose()
      .args(["logs", "--follow", "--tail", "200", "lab"])
      .replace()
      .into(),
  )
}
