use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  if UnfinishedUpdate::load(&installation)?.is_none() {
    stop::run(&installation)?;
  }

  start::run(installation)
}
