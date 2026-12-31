use super::*;

#[derive(Parser)]
pub(crate) struct Restore {
  #[arg(help = "Name of the backup, from `./lab backups`")]
  backup: String,
}

impl Restore {
  pub(crate) fn run(self, installation: Installation) -> Result {
    installation.restore(&self.backup)
  }
}
