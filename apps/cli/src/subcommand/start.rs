use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  let Some(update) = UnfinishedUpdate::load(&installation)? else {
    installation.start()?;

    return UnfinishedUpdate::clean(&installation);
  };

  update.resume(installation)
}
