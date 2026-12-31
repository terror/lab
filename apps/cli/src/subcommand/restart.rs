use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  installation.compose().arg("stop").guard()?;
  installation.start()
}
