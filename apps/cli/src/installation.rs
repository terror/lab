use super::*;

pub(crate) struct Installation {
  pub(crate) directory: Utf8PathBuf,
  lock: Option<File>,
  pub(crate) settings: Settings,
}

impl Installation {
  const CLEAR_LINE: &str = "\u{1b}[2K";
  const COMPOSE: &str = "compose.yaml";
  const COMPOSE_VARIABLES: [&str; 3] = ["COMPOSE_FILE", "COMPOSE_PROFILES", "COMPOSE_PROJECT_NAME"];
  const HEALTH_TIMEOUT: Duration = Duration::from_secs(10);
  const ONE_OFF: &str = "label=com.docker.compose.oneoff=True";
  const PORT: &str = "3000";
  const PROJECT: &str = "label=com.docker.compose.project=lab-server";
  const SETTINGS: &str = ".env";
  const SETUP_LINK: &str = "Open this link to set up Lab: ";
  const VOLUME: &str = "name=lab-server_postgres";

  pub(crate) fn add(
    &mut self,
    profile: Profile,
    name: &str,
    change: impl FnOnce(&mut Settings),
  ) -> Result {
    self.pull(profile).context(error::Download { name })?;

    self.change(|settings| {
      settings.turn(profile, Toggle::On);
      change(settings);
    })?;

    self.start_with(Some(profile))
  }

  pub(crate) fn admin_link(&self) -> Result<String> {
    let output = self
      .inside()
      .arg("link")
      .output()
      .context(error::ServerRead)?;

    if !output.status.success() {
      return Err(Error::server(output.stderr));
    }

    let link = String::from_utf8(output.stdout).context(error::ServerDecode)?;

    Ok(link.trim_end().into())
  }

  pub(crate) fn backups(&self) -> Result<Vec<Backup>> {
    Ok(
      filesystem::names(&self.path("backups"))?
        .iter()
        .filter_map(|name| name.parse().ok())
        .collect(),
    )
  }

  pub(crate) fn change(&mut self, change: impl FnOnce(&mut Settings)) -> Result {
    self.settings = Settings::load(self.path(Self::SETTINGS))?;

    change(&mut self.settings);

    self.settings.save()
  }

  pub(crate) fn check(&self) -> Result {
    if self.healthy() {
      return Ok(());
    }

    ensure! {
      self.lock.is_some() || filesystem::try_lock(&self.directory)?.is_some(),
      error::Busy,
    }

    match UnfinishedUpdate::load(self)? {
      None => error::NotRunning.fail(),
      Some(update) => update.fail(),
    }
  }

  pub(crate) fn compose(&self) -> Command {
    let mut command = Command::new("docker");

    for name in self.settings.names().chain(Self::COMPOSE_VARIABLES) {
      command.env_remove(name);
    }

    command.arg("compose").current_dir(&self.directory);

    command
  }

  pub(crate) fn connect(&self, profile: Profile, address: &str) -> Result {
    let api = Api::open(self)?;

    Provider::find(&api, profile.name())?
      .connect(&api, BTreeMap::from([("address", address.into())]))
  }

  pub(crate) fn disconnect(&mut self, profile: Profile) -> Result {
    let api = Api::open(self)?;

    Provider::find(&api, profile.name())?.disconnect(&api)?;

    self.remove(profile)?;
    self.change(|settings| settings.turn(profile, Toggle::Off))
  }

  pub(crate) fn exists() -> bool {
    Self::folder().is_ok_and(|folder| {
      [Self::SETTINGS, Self::COMPOSE]
        .iter()
        .any(|name| folder.join(name).exists())
    })
  }

  fn find_folder() -> Result<Utf8PathBuf> {
    let executable = env::current_exe()
      .and_then(fs::canonicalize)
      .context(error::Folder)?;

    let mut folder = Utf8PathBuf::from_path_buf(executable)
      .ok()
      .context(error::FolderName)?;

    folder.pop();

    Ok(folder)
  }

  pub(crate) fn folder() -> Result<Utf8PathBuf> {
    static FOLDER: OnceLock<Utf8PathBuf> = OnceLock::new();

    if let Some(folder) = FOLDER.get() {
      return Ok(folder.clone());
    }

    let folder = Self::find_folder()?;

    Ok(FOLDER.get_or_init(|| folder).clone())
  }

  pub(crate) fn has_database() -> Result<bool> {
    let volumes = Command::new("docker")
      .args(["volume", "ls", "--quiet", "--filter", Self::VOLUME])
      .read()?;

    Ok(!volumes.is_empty())
  }

  pub(crate) fn healthy(&self) -> bool {
    agent()
      .get(format!("{}/api/health", self.server()))
      .config()
      .timeout_global(Some(Self::HEALTH_TIMEOUT))
      .build()
      .call()
      .is_ok_and(|response| response.status().is_success())
  }

  pub(crate) fn inside(&self) -> Command {
    let mut command = self.compose();

    command.args(["exec", "-T", "lab", "lab"]);

    command
  }

  pub(crate) fn load() -> Result<Self> {
    let directory = Self::folder()?;

    ensure! {
      Self::exists(),
      error::Elsewhere,
    }

    let path = directory.join(Self::SETTINGS);

    ensure! {
      path.exists(),
      error::SettingsMissing { path },
    }

    Ok(Self {
      settings: Settings::load(path)?,
      directory,
      lock: None,
    })
  }

  pub(crate) fn lock() -> Result<Self> {
    let lock = filesystem::try_lock(&Self::folder()?)?.context(error::Busy)?;

    let installation = Self {
      lock: Some(lock),
      ..Self::load()?
    };

    Self::wait()?;

    Ok(installation)
  }

  pub(crate) fn lock_settled() -> Result<Self> {
    let installation = Self::lock()?;

    match UnfinishedUpdate::load(&installation)? {
      None => Ok(installation),
      Some(update) => update.fail(),
    }
  }

  pub(crate) fn log_end(&self) -> Command {
    let mut command = self.compose();

    command.args(["logs", "--no-log-prefix", "--tail", "20", "lab"]);

    command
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
      .args(["pull", "--policy", "missing"])
      .args(["--quiet", profile.name()])
      .guard()
  }

  pub(crate) fn put_back(&self, backup: &Backup, mut outside: Command) -> Result {
    println!(
      "Backing up what you have now, then going back to {backup}. This can take a few minutes."
    )?;

    self.remove_lab()?;
    self.start_database()?;

    outside
      .args(["restore", backup.as_ref()])
      .guard()
      .context(error::BackupRestore {
        backup: backup.clone(),
      })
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

  pub(crate) fn remove_lab(&self) -> Result<(), CommandError> {
    self
      .compose()
      .args(["--progress", "quiet", "rm", "--stop", "--force", "lab"])
      .silent()
      .guard()
  }

  pub(crate) fn require(&self, backup: &Backup) -> Result {
    ensure! {
      self.backups()?.contains(backup),
      error::BackupMissing { backup: backup.clone() },
    }

    Ok(())
  }

  pub(crate) fn restore(&self, backup: &Backup) -> Result {
    self.require(backup)?;

    match self.put_back(backup, self.outside()) {
      Err(err) => err.after(self.start()),
      Ok(()) => self.start(),
    }
  }

  pub(crate) fn running(&self) -> Result<bool> {
    let running = self
      .compose()
      .args(["ps", "--quiet", "--status", "running", "lab"])
      .read()?;

    Ok(!running.is_empty())
  }

  pub(crate) fn running_version(&self) -> Result<Version> {
    let image = self
      .compose()
      .args(["ps", "--format", "{{.Image}}", "lab"])
      .read()?;

    match image.rsplit_once(':') {
      None | Some(("sha256", _)) => self.settings.version(),
      Some((_name, version)) => Ok(version.parse()?),
    }
  }

  pub(crate) fn server(&self) -> String {
    let port = self.settings.get("LAB_PORT").unwrap_or(Self::PORT);

    format!("http://127.0.0.1:{port}")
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
        .map(|line| line.trim_start_matches(Self::CLEAR_LINE))
        .rfind(|line| line.starts_with(Self::SETUP_LINK))
        .map(Into::into),
    )
  }

  pub(crate) fn start(&self) -> Result {
    self.start_with(None)
  }

  pub(crate) fn start_database(&self) -> Result<(), CommandError> {
    self
      .compose()
      .args(["up", "--detach", "--quiet-pull", "--wait", "postgres"])
      .guard()
  }

  fn start_lab(&self) -> Result {
    let started = self
      .compose()
      .args(["up", "--detach", "--quiet-pull", "--remove-orphans"])
      .args(["--wait", "lab"])
      .guard();

    if started.is_err() {
      eprintln!();

      self.log_end().stdout(io::stderr()).guard().ok();
    }

    started.context(error::Start)?;

    println!("Lab is running at {}", self.settings.origin()?)?;

    match self.setup_link() {
      Err(err) => err.warn(),
      Ok(None) => {}
      Ok(Some(link)) => println!("{link}")?,
    }

    Ok(())
  }

  fn start_profile(&self, profile: Profile) -> Result {
    self
      .compose()
      .args(["--profile", profile.name(), "up", "--detach"])
      .args(["--no-deps", "--quiet-pull", "--wait", profile.name()])
      .guard()
      .context(error::ProfileStart { profile })
  }

  pub(crate) fn start_with(&self, added: Option<Profile>) -> Result {
    self.start_lab()?;

    for profile in self.settings.profiles() {
      match self.start_profile(profile) {
        Err(err) if added == Some(profile) => return Err(err),
        Err(err) => err.warn(),
        Ok(()) => {}
      }
    }

    Ok(())
  }

  pub(crate) fn versions(&self) -> Result<(Version, Version)> {
    let expected = match UnfinishedUpdate::load(self)? {
      None => self.settings.version()?,
      Some(update) => update.expected(),
    };

    Ok((self.running_version()?, expected))
  }

  fn wait() -> Result {
    let containers = Command::new("docker")
      .args(["ps", "--format", "{{.Names}}"])
      .args(["--filter", Self::PROJECT, "--filter", Self::ONE_OFF])
      .read()?;

    if containers.is_empty() {
      return Ok(());
    }

    println!(
      "Waiting for a backup or restore that is still running. If it never ends, stop it with `docker stop {}`.",
      containers.lines().collect::<Vec<&str>>().join(" "),
    )?;

    Command::new("docker")
      .arg("wait")
      .args(containers.lines())
      .silent()
      .guard()
      .ok();

    Ok(())
  }

  pub(crate) fn works(&self, profile: Profile) -> Result<bool> {
    let health = self
      .compose()
      .args(["ps", "--format", "{{.Health}}", profile.name()])
      .read()?;

    Ok(health == "healthy")
  }
}
