use {super::*, pretty_assertions::assert_eq};

static PROGRAMS: Mutex<()> = Mutex::new(());

const SETTINGS: &str = "LAB_ORIGIN=http://localhost:3000\nLAB_PORT=1\nLAB_VERSION=foo\n";

pub(crate) const UPDATED: &str = "LAB_ORIGIN=http://localhost:3000\nLAB_PORT=1\nLAB_VERSION=bar\n";

pub(crate) struct Test {
  answers: Vec<(String, String)>,
  arguments: Vec<String>,
  commands: Option<String>,
  elsewhere: bool,
  installed: String,
  settings: Option<String>,
  stderr: String,
  stdout: String,
  tempdir: TempDir,
}

impl Test {
  pub(crate) fn answer(mut self, command: &str, script: &str) -> Self {
    self.answers.push((command.into(), script.into()));
    self
  }

  pub(crate) fn args<const N: usize>(mut self, arguments: [&str; N]) -> Self {
    self.arguments = arguments.map(Into::into).into();
    self
  }

  pub(crate) fn backup(self, name: &str) -> Self {
    fs::create_dir(self.directory().join("backups").join(name)).unwrap();
    self
  }

  pub(crate) fn commands(mut self, commands: &str) -> Self {
    assert!(self.commands.replace(commands.into()).is_none());
    self
  }

  pub(crate) fn directory(&self) -> PathBuf {
    self.tempdir.path().canonicalize().unwrap()
  }

  pub(crate) fn elsewhere(mut self) -> Self {
    fs::remove_file(self.directory().join(".env")).unwrap();
    fs::remove_file(self.directory().join("compose.yaml")).unwrap();
    self.elsewhere = true;
    self
  }

  #[track_caller]
  pub(crate) fn failure(self) -> Self {
    self.status(1)
  }

  fn install(&self, name: &str) {
    let arms = self
      .answers
      .iter()
      .filter_map(|(command, script)| {
        let arguments = command.strip_prefix(name)?.trim_start();
        Some(format!("  '{arguments}'*) {script} ;;\n"))
      })
      .collect::<String>();

    let path = self.directory().join("bin").join(name);

    let _guard = PROGRAMS.lock().unwrap();

    fs::write(
      &path,
      format!(
        "#!/bin/sh\ncd '{}'\necho \"{name} $*\" >> commands\ncase \"$*\" in\n{arms}esac\n",
        self.directory().display(),
      ),
    )
    .unwrap();

    fs::set_permissions(&path, Permissions::from_mode(0o755)).unwrap();
  }

  pub(crate) fn installed(mut self, settings: &str) -> Self {
    fs::write(self.directory().join(".env"), settings).unwrap();
    self.installed = settings.into();
    self
  }

  pub(crate) fn interrupted(self, started: bool, undoing: bool) -> Self {
    let directory = self.directory();

    let guard = PROGRAMS.lock().unwrap();

    fs::copy(directory.join("lab"), directory.join("lab.new")).unwrap();
    fs::write(directory.join("lab.old"), "old").unwrap();
    fs::write(directory.join("compose.yaml.new"), "new").unwrap();
    fs::write(directory.join("compose.yaml.old"), "old").unwrap();

    fs::write(
      directory.join("update.json"),
      format!(
        r#"{{"backup":"2026-01-02T03-04-05.678Z","previous":"foo","started":{started},"undoing":{undoing},"version":"bar"}}"#
      ),
    )
    .unwrap();

    if started {
      fs::copy(directory.join("lab.new"), directory.join("lab")).unwrap();
      fs::write(directory.join(".env"), UPDATED).unwrap();
      fs::write(directory.join("compose.yaml"), "new").unwrap();
    }

    drop(guard);

    self
  }

  pub(crate) fn new() -> Self {
    let tempdir = tempfile::tempdir().unwrap();
    let directory = tempdir.path().canonicalize().unwrap();

    fs::create_dir(directory.join("backups")).unwrap();
    fs::create_dir(directory.join("bin")).unwrap();
    fs::write(directory.join(".env"), SETTINGS).unwrap();
    fs::write(directory.join("compose.yaml"), "foo").unwrap();

    {
      let _guard = PROGRAMS.lock().unwrap();

      fs::copy(env!("CARGO_BIN_EXE_lab"), directory.join("lab")).unwrap();
    }

    Self {
      answers: Vec::new(),
      arguments: Vec::new(),
      commands: None,
      elsewhere: false,
      installed: SETTINGS.into(),
      settings: None,
      stderr: String::new(),
      stdout: String::new(),
      tempdir,
    }
  }

  pub(crate) fn read(&self, name: &str) -> String {
    fs::read_to_string(self.directory().join(name)).unwrap()
  }

  pub(crate) fn running(self) -> Self {
    self.answer("docker compose ps --quiet --status running lab", "echo foo")
  }

  pub(crate) fn settings(mut self, settings: &str) -> Self {
    assert!(self.settings.replace(settings.into()).is_none());
    self
  }

  #[track_caller]
  pub(crate) fn status(self, code: i32) -> Self {
    self.install("curl");
    self.install("docker");

    if self
      .answers
      .iter()
      .any(|(command, _script)| command == "df")
    {
      self.install("df");
    }

    let mut command = Command::new(self.directory().join("lab"));

    command
      .args(&self.arguments)
      .current_dir("/")
      .env_clear()
      .env("LAB_RELEASE", "https://foo.example")
      .env(
        "PATH",
        format!("{}:/bin:/usr/bin", self.directory().join("bin").display()),
      )
      .stderr(Stdio::piped())
      .stdin(Stdio::null())
      .stdout(Stdio::piped());

    let child = {
      let _guard = PROGRAMS.lock().unwrap();

      command.spawn().unwrap()
    };

    let output = child.wait_with_output().unwrap();

    assert_eq!(str::from_utf8(&output.stderr).unwrap(), self.stderr);
    assert_eq!(str::from_utf8(&output.stdout).unwrap(), self.stdout);
    assert_eq!(output.status.code(), Some(code));

    if let Some(commands) = &self.commands {
      assert_eq!(&self.read("commands"), commands);
    }

    if !self.elsewhere {
      assert_eq!(
        self.read(".env"),
        self.settings.as_deref().unwrap_or(&self.installed)
      );
    }

    Self {
      answers: Vec::new(),
      arguments: Vec::new(),
      commands: None,
      settings: None,
      stderr: String::new(),
      stdout: String::new(),
      ..self
    }
  }

  pub(crate) fn stderr(mut self, stderr: &str) -> Self {
    self.stderr = stderr.into();
    self
  }

  pub(crate) fn stdout(mut self, stdout: &str) -> Self {
    self.stdout = stdout.into();
    self
  }

  #[track_caller]
  pub(crate) fn success(self) -> Self {
    self.status(0)
  }
}
