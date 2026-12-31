use super::*;

pub(crate) struct Installation {
  pub(crate) directory: Utf8PathBuf,
  pub(crate) settings: Settings,
}

impl Installation {
  const COMPOSE_VARIABLES: [&str; 3] = ["COMPOSE_FILE", "COMPOSE_PROFILES", "COMPOSE_PROJECT_NAME"];
  const SETUP_LINK: &str = "Open this link to set up Lab: ";

  pub(crate) fn backups(&self) -> Result<Vec<String>> {
    let mut backups = filesystem::names(&self.path("backups"))?;

    backups.retain(|name| name.starts_with(|c: char| c.is_ascii_digit()));

    Ok(backups)
  }

  pub(crate) fn compose(&self) -> Command {
    let mut command = Command::new("docker");

    for name in self.settings.names().chain(Self::COMPOSE_VARIABLES) {
      command.env_remove(name);
    }

    command.arg("compose").current_dir(&self.directory);

    command
  }

  pub(crate) fn connect(&self, provider: &str, answers: &[&str]) -> Result {
    let input = answers
      .iter()
      .flat_map(|answer| [*answer, "\n"])
      .collect::<String>();

    Ok(
      self
        .inside()
        .args(["providers", "connect", provider])
        .guard_input(&input)?,
    )
  }

  pub(crate) fn disconnect(&self, provider: &str) -> Result {
    Ok(
      self
        .inside()
        .args(["providers", "disconnect", provider])
        .guard()?,
    )
  }

  pub(crate) fn inside(&self) -> Command {
    let mut command = self.compose();

    command.args(["exec", "-T", "lab", "lab"]);

    command
  }

  pub(crate) fn load() -> Result<Self> {
    let executable = env::current_exe()
      .and_then(fs::canonicalize)
      .context(error::Folder)?;

    let mut directory = Utf8PathBuf::from_path_buf(executable)
      .ok()
      .context(error::FolderName)?;

    directory.pop();

    Ok(Self {
      settings: Settings::load(directory.join(".env"))?,
      directory,
    })
  }

  pub(crate) fn outside(&self) -> Command {
    let mut command = self.compose();

    command.args(["--progress", "quiet", "run", "--rm", "--no-deps", "-T"]);
    command.args(["lab", "lab"]);

    command
  }

  pub(crate) fn path(&self, name: &str) -> Utf8PathBuf {
    self.directory.join(name)
  }

  pub(crate) fn pull(&self, profile: Profile) -> Result<(), CommandError> {
    self
      .compose()
      .args(["--profile", profile.name()])
      .args(["pull", "--policy", "missing", "--quiet", profile.name()])
      .guard()
  }

  pub(crate) fn remove(&self, profile: Profile) -> Result {
    Ok(
      self
        .compose()
        .args(["--progress", "quiet", "--profile", profile.name()])
        .args(["rm", "--stop", "--force", profile.name()])
        .guard()?,
    )
  }

  pub(crate) fn restore(&self, name: &str) -> Result {
    ensure! {
      self.path("backups").join(name).is_dir(),
      error::BackupMissing { name },
    }

    self.compose().args(["stop", "lab"]).guard()?;

    self
      .compose()
      .args(["up", "--detach", "--quiet-pull", "--wait", "postgres"])
      .guard()?;

    let restored = self.outside().args(["restore", name]).guard();

    self.start()?;

    restored.context(error::BackupRestore { name })
  }

  pub(crate) fn running(&self) -> Result<bool> {
    let running = self
      .compose()
      .args(["ps", "--quiet", "--status", "running", "lab"])
      .read()?;

    Ok(!running.is_empty())
  }

  pub(crate) fn save_settings(&self) -> Result {
    self.settings.save()
  }

  fn setup_link(&self) -> Result<Option<String>> {
    let container = self.compose().args(["ps", "--quiet", "lab"]).read()?;

    let started = Command::new("docker")
      .args(["inspect", "--format", "{{.State.StartedAt}}", &container])
      .read()?;

    let log = self
      .compose()
      .args(["logs", "--no-log-prefix", "--since", &started, "lab"])
      .read()?;

    Ok(
      log
        .lines()
        .rfind(|line| line.starts_with(Self::SETUP_LINK))
        .map(Into::into),
    )
  }

  pub(crate) fn start(&self) -> Result {
    let started = self
      .compose()
      .args([
        "up",
        "--detach",
        "--quiet-pull",
        "--remove-orphans",
        "--wait",
      ])
      .guard();

    if started.is_err() {
      eprintln!();

      self
        .compose()
        .args(["logs", "--no-log-prefix", "--tail", "20", "lab"])
        .stdout(io::stderr())
        .guard()
        .ok();
    }

    started.context(error::Start)?;

    println!("Lab is running at {}", self.settings.origin()?)?;

    if let Some(link) = self.setup_link()? {
      println!("{link}")?;
    }

    Ok(())
  }
}
