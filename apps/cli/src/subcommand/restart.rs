use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  if UnfinishedUpdate::load(&installation)?.is_none() {
    installation.compose().arg("stop").guard()?;
  }

  start::run(installation)
}
