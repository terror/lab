use super::*;

#[derive(Parser)]
pub(crate) struct Switch {
  version: Version,
}

impl Switch {
  const COMPOSE: &str = include_str!("../../../../deploy/compose.yaml");

  fn pull(&self, installation: &Installation) -> Result {
    filesystem::write(&installation.path(UnfinishedUpdate::COMPOSE), Self::COMPOSE)?;

    let pull = || {
      let mut command = installation.compose();

      command.env("LAB_VERSION", self.version.as_ref()).args([
        "--file",
        UnfinishedUpdate::COMPOSE,
        "pull",
        "--quiet",
      ]);

      command
    };

    let pulled = pull()
      .args(["--policy", "missing", "lab", "postgres"])
      .guard();

    if pulled.is_err() {
      UnfinishedUpdate::clean(installation)?;
    }

    pulled.context(error::Download {
      name: format!("Lab {}", self.version),
    })?;

    pull().arg("--ignore-pull-failures").silent().guard().ok();

    Ok(())
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    let previous = installation.settings.version()?;

    println!("Updating Lab from {previous} to {}", self.version)?;

    self.pull(&installation)?;

    UnfinishedUpdate::begin(installation, previous, self.version)
  }
}
