use super::*;

const GIGABYTE: u64 = 1_000_000_000;

const LOW_SPACE: u64 = 5 * GIGABYTE;

fn address(installation: &Installation) -> Result<String> {
  let origin = installation.settings.origin()?.parse::<Origin>()?;

  Ok(format!("People open Lab at {origin}"))
}

fn backups(installation: &Installation) -> Result<String> {
  let last = installation
    .backups()?
    .pop()
    .filter(Backup::is_recent)
    .context(error::BackupOld)?;

  Ok(format!("The last backup is from {}", last.time()))
}

fn computer(api: &Api) -> Result<String> {
  #[derive(Deserialize)]
  struct Computer {
    provider: Option<IgnoredAny>,
  }

  if api.get::<Computer>("computer", &[])?.provider.is_none() {
    return Ok("Lab has no computer to run code on, which is optional".into());
  }

  api.get::<IgnoredAny>("computer/cloud", &[])?;

  Ok("Lab can reach its computer".into())
}

fn model(api: &Api) -> Result<String> {
  let model = api
    .get::<Catalog>("models", &[])?
    .default
    .context(error::ModelMissing)?;

  Ok(format!("New chats use {model}"))
}

fn profile(installation: &Installation, profile: Profile) -> Result<String> {
  ensure! {
    installation.works(profile)?,
    error::ProfileDown { profile },
  }

  Ok(format!("{profile} is running"))
}

pub(crate) fn run(installation: Installation) -> Result {
  if let Err(err) = installation.check() {
    installation.log_end().guard()?;

    return Err(err);
  }

  let api = Api::open(&installation)?;

  let checks = [
    version(&installation),
    model(&api),
    computer(&api),
    address(&installation),
    backups(&installation),
    space(&installation),
  ]
  .into_iter()
  .chain(
    installation
      .settings
      .profiles()
      .into_iter()
      .filter(|on| *on != Profile::Computer)
      .map(|on| profile(&installation, on)),
  )
  .map(Check)
  .collect::<Vec<Check>>();

  for check in &checks {
    println!("{check}")?;
  }

  let problems = checks.iter().filter(|check| check.failed()).count();

  ensure! {
    problems == 0,
    error::Problems { count: Count::new(problems, "problem") },
  }

  Ok(())
}

fn space(installation: &Installation) -> Result<String> {
  let report = installation
    .compose()
    .args(["exec", "-T", "lab", "df", "-Pk", "/data"])
    .read()?;

  let free = report
    .lines()
    .last()
    .and_then(|line| line.split_whitespace().nth(3))
    .and_then(|kibibytes| kibibytes.parse::<u64>().ok())
    .context(error::SpaceRead { report: &report })?
    * 1024;

  let gigabytes = free / GIGABYTE;

  ensure! {
    free >= LOW_SPACE,
    error::SpaceLow { gigabytes },
  }

  Ok(format!("{gigabytes} GB of disk space is left"))
}

fn version(installation: &Installation) -> Result<String> {
  let (running, version) = installation.versions()?;

  ensure! {
    running == version,
    error::VersionBehind { running, version },
  }

  Ok("Lab is running".into())
}
