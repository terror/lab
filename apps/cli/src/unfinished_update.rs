use super::*;

#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct UnfinishedUpdate {
  backup: Backup,
  pub(crate) previous: Version,
  started: bool,
  undoing: bool,
  pub(crate) version: Version,
}

impl UnfinishedUpdate {
  pub(crate) const COMPOSE: &str = "compose.yaml.new";
  const FILES: [&str; 2] = ["lab", "compose.yaml"];
  const MARK: &str = "update.json";
  const PREVIOUS: &str = "compose.yaml.old";

  fn advance(mut self, mut installation: Installation) -> Result {
    let Err(err) = self.switch(&mut installation) else {
      return self.settle(&installation);
    };

    err.report();

    self.undo(&mut installation)?;

    error::UpdateUndone {
      previous: self.previous,
      version: self.version,
    }
    .fail()
  }

  fn back_up(installation: &Installation, version: &Version) -> Result<Backup> {
    println!(
      "Backing Lab up first. It’s off until the update is done, which can take a few minutes."
    )?;

    let before = installation.backups()?;

    installation
      .compose()
      .args(["stop", "lab"])
      .guard()
      .and_then(|()| installation.start_database())
      .and_then(|()| {
        Self::outside(installation, Self::COMPOSE, version)
          .arg("backup")
          .guard()
      })
      .context(error::UpdateBackup)?;

    installation
      .backups()?
      .into_iter()
      .rfind(|backup| !before.contains(backup))
      .context(error::UpdateBackupMissing)
  }

  pub(crate) fn begin(installation: Installation, previous: Version, version: Version) -> Result {
    Self::copy(&installation, "", ".old")?;

    match Self::prepare(&installation, previous, version) {
      Err(err) => {
        Self::clean(&installation)?;
        installation.start()?;
        Err(err)
      }
      Ok(update) => update.advance(installation),
    }
  }

  pub(crate) fn clean(installation: &Installation) -> Result {
    filesystem::remove_file_opt(&installation.path(Self::MARK))?;

    for name in Self::FILES {
      for suffix in ["new", "old", "tmp"] {
        filesystem::remove_file_opt(&installation.path(&format!("{name}.{suffix}")))?;
      }
    }

    Ok(())
  }

  fn copy(installation: &Installation, from: &str, to: &str) -> Result {
    for name in Self::FILES {
      Self::copy_file(installation, name, from, to)?;
    }

    Ok(())
  }

  fn copy_file(installation: &Installation, name: &str, from: &str, to: &str) -> Result {
    Ok(filesystem::replace(
      &installation.path(&format!("{name}{from}")),
      &installation.path(&format!("{name}{to}")),
    )?)
  }

  pub(crate) fn exists(installation: &Installation) -> bool {
    installation.path(Self::PREVIOUS).exists()
  }

  pub(crate) fn expected(self) -> Version {
    if self.undoing {
      self.previous
    } else {
      self.version
    }
  }

  pub(crate) fn fail<T>(self) -> Result<T> {
    if self.undoing {
      return error::UndoUnfinished {
        previous: self.previous,
      }
      .fail();
    }

    error::UpdateUnfinished {
      previous: self.previous,
      version: self.version,
    }
    .fail()
  }

  pub(crate) fn finish(mut self, mut installation: Installation) -> Result {
    println!("Finishing the update to Lab {}", self.version)?;

    if !self.started {
      return match Self::prepare(&installation, self.previous.clone(), self.version.clone()) {
        Err(err) => {
          self.undo(&mut installation)?;
          Err(err)
        }
        Ok(update) => update.advance(installation),
      };
    }

    self.undoing = false;
    self.save(&installation)?;

    let Err(err) = self.switch(&mut installation) else {
      return self.settle(&installation);
    };

    err.report();

    error::UpdateStuck {
      previous: self.previous,
      version: self.version,
    }
    .fail()
  }

  pub(crate) fn forget(installation: &mut Installation) -> Result {
    if let Some(update) = Self::load(installation)? {
      installation.change(|settings| settings.set_version(&update.previous))?;

      Self::copy(installation, ".old", "")?;
    }

    Self::clean(installation)
  }

  pub(crate) fn load(installation: &Installation) -> Result<Option<Self>> {
    Ok(
      filesystem::read_to_string_opt(&installation.path(Self::MARK))?
        .and_then(|text| serde_json::from_str(&text).ok()),
    )
  }

  fn outside(installation: &Installation, compose: &str, version: &Version) -> Command {
    let mut command = installation.compose();

    command
      .env("LAB_VERSION", version.as_ref())
      .args(["--file", compose, "--progress", "quiet"])
      .args(["run", "--rm", "--no-deps", "-T", "lab", "lab"]);

    command
  }

  fn prepare(installation: &Installation, previous: Version, version: Version) -> Result<Self> {
    let update = Self {
      backup: Self::back_up(installation, &version)?,
      previous,
      started: false,
      undoing: false,
      version,
    };

    update.save(installation)?;

    Ok(update)
  }

  pub(crate) fn resume(mut self, mut installation: Installation) -> Result {
    if self.undoing {
      self.undo(&mut installation)
    } else {
      self.finish(installation)
    }
  }

  fn save(&self, installation: &Installation) -> Result {
    let mark = installation.path(Self::MARK);

    let new = mark.with_extension("new");

    filesystem::write(&new, &json!(self).to_string())?;
    filesystem::sync(&new)?;
    filesystem::rename(&new, &mark)?;

    Ok(filesystem::sync(&installation.directory)?)
  }

  fn settle(&self, installation: &Installation) -> Result {
    Self::clean(installation)?;

    let images = installation
      .compose()
      .env("LAB_VERSION", self.previous.as_ref())
      .args(["--profile", Profile::Computer.name(), "config", "--images"])
      .read()
      .unwrap_or_default();

    let images = images
      .lines()
      .filter(|image| image.contains(&format!(":{}", self.previous)))
      .collect::<Vec<&str>>();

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

  fn switch(&mut self, installation: &mut Installation) -> Result {
    Self::copy(installation, ".new", "")?;

    installation.change(|settings| settings.set_version(&self.version))?;

    if !self.started {
      installation.remove_lab()?;

      self.started = true;
      self.save(installation)?;
    }

    installation.start()
  }

  pub(crate) fn undo(&mut self, installation: &mut Installation) -> Result {
    println!("Going back to Lab {}", self.previous)?;

    if self.started {
      installation.require(&self.backup)?;
    }

    self.undoing = true;
    self.save(installation)?;

    if self.started {
      installation
        .put_back(
          &self.backup,
          Self::outside(installation, Self::PREVIOUS, &self.previous),
        )
        .context(error::UndoFailed {
          previous: self.previous.clone(),
          version: self.version.clone(),
        })?;

      self.started = false;
      self.save(installation)?;
    }

    installation.change(|settings| settings.set_version(&self.previous))?;

    Self::copy_file(installation, "compose.yaml", ".old", "")?;

    installation.start()?;

    Self::copy_file(installation, "lab", ".old", "")?;

    Self::clean(installation)
  }
}
