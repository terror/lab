use super::*;

#[derive(Parser)]
pub(crate) struct Switch {
  version: Version,
}

impl Switch {
  const COMPOSE: &str = include_str!("../../../../deploy/compose.yaml");
  const FILES: [&str; 2] = ["compose.yaml", "lab"];

  fn finish(installation: &Installation, images: &[String]) -> Result {
    for name in Self::FILES {
      filesystem::remove_file_opt(&installation.path(&format!("{name}.old")))?;
    }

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
    const NEW: &str = "compose.yaml.new";

    filesystem::write(&installation.path(NEW), Self::COMPOSE)?;

    let pull = || {
      let mut command = installation.compose();

      command
        .env("LAB_VERSION", self.version.as_ref())
        .args(["--file", NEW, "pull", "--quiet"]);

      command
    };

    let pulled = pull()
      .args(["--policy", "missing", "lab", "postgres"])
      .guard();

    if pulled.is_err() {
      for name in Self::FILES {
        filesystem::remove_file_opt(&installation.path(&format!("{name}.new")))?;
      }
    }

    pulled.context(error::Download {
      name: format!("Lab {}", self.version),
    })?;

    pull().arg("--ignore-pull-failures").silent().guard().ok();

    Ok(())
  }

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    let previous = installation.settings.version()?;

    println!("Updating Lab from {previous} to {}", self.version)?;

    self.pull(&installation)?;

    let images = Self::images(&installation, &previous)?;
    let last = installation.backups()?.pop();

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

    installation.settings.set_version(&self.version);
    installation.save_settings()?;

    let Err(err) = installation.start() else {
      return Self::finish(&installation, &images);
    };

    err.report();
    eprintln!("Going back to Lab {previous}");

    Self::undo(&mut installation, &previous, last.as_ref())?;

    error::UpdateUndone {
      previous,
      version: self.version,
    }
    .fail()
  }

  fn undo(installation: &mut Installation, previous: &Version, last: Option<&Backup>) -> Result {
    installation.compose().args(["stop", "lab"]).guard().ok();

    for name in Self::FILES {
      filesystem::rename(
        &installation.path(&format!("{name}.old")),
        &installation.path(name),
      )?;
    }

    installation.settings.set_version(previous);
    installation.save_settings()?;

    let saved = installation
      .backups()?
      .into_iter()
      .find(|backup| last.is_none_or(|last| backup > last));

    match saved {
      None => installation.start(),
      Some(saved) => installation.restore(&saved),
    }
  }
}
