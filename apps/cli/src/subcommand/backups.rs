use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  let backups = installation.backups()?;

  if backups.is_empty() {
    return println!("No backups yet");
  }

  for backup in backups {
    println!("{backup}")?;
  }

  Ok(())
}
