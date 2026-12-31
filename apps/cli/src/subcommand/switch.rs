use super::*;

#[derive(Parser)]
pub(crate) struct Switch {
  version: Version,
}

impl Switch {
  const COMPOSE: &str = include_str!("../../../../deploy/compose.yaml");
  const FILES: [&str; 2] = ["compose.yaml", "lab"];
  const NEW: &str = "compose.yaml.new";

  fn back_up(&self, installation: &Installation) -> Result<Option<Backup>> {
    println!(
      "Backing Lab up first. It’s off until the update is done, which can take a few minutes."
    )?;

    let before = installation.backups()?;

    let saved = installation
      .compose()
      .args(["stop", "lab"])
      .guard()
      .and_then(|()| installation.start_database())
      .and_then(|()| {
        self
          .compose(installation)
          .args(["--progress", "quiet", "run", "--rm", "--no-deps", "-T"])
          .args(["lab", "lab", "backup"])
          .guard()
      });

    if saved.is_err() {
      Self::remove(installation, "new")?;
      installation.start()?;
    }

    saved.context(error::UpdateBackup)?;

    Ok(
      installation
        .backups()?
        .into_iter()
        .rfind(|backup| !before.contains(backup)),
    )
  }

  fn compose(&self, installation: &Installation) -> Command {
    let mut command = installation.compose();

    command
      .env("LAB_VERSION", self.version.as_ref())
      .args(["--file", Self::NEW]);

    command
  }

  fn finish(installation: &Installation, images: &[String]) -> Result {
    Self::remove(installation, "old")?;

    if !images.is_empty() {
      Command::new("docker")
        .args(["image", "rm"])
        .args(images)
        .silent()
        .guard()
        .ok();
    }

    Ok(())
  }

  fn images(installation: &Installation, version: &Version) -> Result<Vec<String>> {
    let images = installation
      .compose()
      .args(["--profile", Profile::Computer.name(), "config", "--images"])
      .read()?;

    Ok(
      images
        .lines()
        .filter(|image| image.contains(&format!(":{version}")))
        .map(Into::into)
        .collect(),
    )
  }

  fn pull(&self, installation: &Installation) -> Result {
    filesystem::write(&installation.path(Self::NEW), Self::COMPOSE)?;

    let pull = || {
      let mut command = self.compose(installation);

      command.args(["pull", "--quiet"]);

      command
    };

    let pulled = pull()
      .args(["--policy", "missing", "lab", "postgres"])
      .guard();

    if pulled.is_err() {
      Self::remove(installation, "new")?;
    }

    pulled.context(error::Download {
      name: format!("Lab {}", self.version),
    })?;

    pull().arg("--ignore-pull-failures").silent().guard().ok();

    Ok(())
  }

  fn remove(installation: &Installation, suffix: &str) -> Result {
    for name in Self::FILES {
      filesystem::remove_file_opt(&installation.path(&format!("{name}.{suffix}")))?;
    }

    Ok(())
  }

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    let previous = installation.settings.version()?;

    println!("Updating Lab from {previous} to {}", self.version)?;

    self.pull(&installation)?;

    let images = Self::images(&installation, &previous)?;
    let saved = self.back_up(&installation)?;

    for name in Self::FILES {
      filesystem::copy(
        &installation.path(name),
        &installation.path(&format!("{name}.old")),
      )?;
    }

    for name in Self::FILES {
      filesystem::rename(
        &installation.path(&format!("{name}.new")),
        &installation.path(name),
      )?;
    }

    installation.change(|settings| settings.set_version(&self.version))?;

    let Err(err) = installation.start() else {
      return Self::finish(&installation, &images);
    };

    err.report();
    eprintln!("Going back to Lab {previous}");

    Self::undo(&mut installation, &previous, saved.as_ref())?;

    error::UpdateUndone {
      previous,
      version: self.version,
    }
    .fail()
  }

  fn undo(installation: &mut Installation, previous: &Version, saved: Option<&Backup>) -> Result {
    installation.compose().args(["stop", "lab"]).guard().ok();

    for name in Self::FILES {
      filesystem::rename(
        &installation.path(&format!("{name}.old")),
        &installation.path(name),
      )?;
    }

    installation.change(|settings| settings.set_version(previous))?;

    match saved {
      None => installation.start(),
      Some(saved) => installation.restore(saved),
    }
  }
}
