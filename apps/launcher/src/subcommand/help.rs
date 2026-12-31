use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  println!("{}", Help::new())?;

  Ok(installation.outside().arg("help").guard()?)
}
