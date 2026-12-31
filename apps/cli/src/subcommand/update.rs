use super::*;

#[derive(Parser)]
pub(crate) struct Update {
  #[arg(help = "Version to move to, instead of the latest")]
  version: Option<Version>,
}

impl Update {
  const RELEASES: &str = "https://github.com/terror/lab/releases/download";
  const TARGET: &str = env!("TARGET");

  fn download(path: &Utf8Path, version: &Version) -> Result {
    let release =
      env::var("LAB_RELEASE").unwrap_or_else(|_| format!("{}/{version}", Self::RELEASES));

    Command::new("curl")
      .args(["--fail", "--silent", "--show-error", "--location"])
      .args(["--output", path.as_str()])
      .arg(format!("{release}/lab-{}", Self::TARGET))
      .guard()
      .context(error::Download {
        name: format!("Lab {version}"),
      })?;

    Ok(filesystem::make_executable(path)?)
  }

  fn replace(version: &Version) -> Result {
    let folder = Installation::folder()?;

    let new = folder.join("lab.new");

    Self::download(&new, version)?;

    filesystem::rename(&new, &folder.join("lab"))?;

    println!("The `lab` on this computer is now version {version}")
  }

  fn resume(self, mut update: UnfinishedUpdate, mut installation: Installation) -> Result {
    match self.version {
      None => update.resume(installation),
      Some(version) if version == update.previous => update.undo(&mut installation),
      Some(version) if version == update.version => update.finish(installation),
      Some(_) => update.fail(),
    }
  }

  pub(crate) fn run(self) -> Result {
    if !Installation::exists() {
      return Self::replace(&self.version()?);
    }

    let installation = Installation::lock()?;

    if let Some(update) = UnfinishedUpdate::load(&installation)? {
      return self.resume(update, installation);
    }

    let current = installation.settings.version()?;
    let version = self.version()?;

    if version == current {
      if UnfinishedUpdate::exists(&installation) {
        return start::run(installation);
      }

      return println!("Lab {version} is the latest version");
    }

    let launcher = installation.path("lab.new");

    Self::download(&launcher, &version)?;

    let mut switch = Command::new(launcher);

    switch.args(["switch", version.as_ref()]);

    if !version.is_older_than(&current) {
      return Err(switch.replace().into());
    }

    drop(installation);

    match switch.guard() {
      Err(CommandError::Status { .. }) => process::exit(1),
      result => result?,
    }

    println!(
      "\
Lab {version} may not work with what {current} changed in your chats and settings.
Go back to the backup from just before you updated: find it with `./lab backups`, then run `./lab restore` with its name."
    )
  }

  fn version(self) -> Result<Version> {
    self.version.map_or_else(Version::latest, Ok)
  }
}
