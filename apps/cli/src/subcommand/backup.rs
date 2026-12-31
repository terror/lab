use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  ensure! {
    installation.healthy(),
    error::NotRunning,
  }

  Err(installation.inside().arg("backup").replace().into())
}
