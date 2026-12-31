use super::*;

pub(crate) fn run(installation: &Installation) -> Result {
  Ok(
    installation
      .compose()
      .args(["--profile", "*", "down"])
      .guard()?,
  )
}
