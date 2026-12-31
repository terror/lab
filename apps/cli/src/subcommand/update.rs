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

    let version = self.version()?;

    if version == installation.settings.version()? {
      if UnfinishedUpdate::exists(&installation) {
        return start::run(installation);
      }

      return println!("Lab {version} is the latest version");
    }

    let launcher = installation.path("lab.new");

    Self::download(&launcher, &version)?;

    Err(
      Command::new(launcher)
        .args(["switch", version.as_ref()])
        .replace()
        .into(),
    )
  }

  fn version(self) -> Result<Version> {
    self.version.map_or_else(Version::latest, Ok)
  }
}
