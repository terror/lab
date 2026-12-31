use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum Error {
  #[snafu(display(
    "Lab isn’t in this folder. To use one on another computer, run `lab sign-in https://lab.example.com` with its address."
  ))]
  AccountMissing { backtrace: Option<Backtrace> },
  #[snafu(display(
    "Could not read `{path}`. Run `lab sign-in` with your Lab’s address to sign in again."
  ))]
  AccountRead {
    backtrace: Option<Backtrace>,
    path: Utf8PathBuf,
    source: serde_json::Error,
  },
  #[snafu(display("Lab has a question. Answer it at {address}"))]
  AnswerAsking {
    address: String,
    backtrace: Option<Backtrace>,
  },
  #[snafu(display("Lab couldn’t finish the answer: {message}"))]
  AnswerFailed {
    backtrace: Option<Backtrace>,
    message: String,
  },
  #[snafu(display("Lost the connection. The answer is at {address}"))]
  AnswerLost {
    address: String,
    backtrace: Option<Backtrace>,
  },
  #[snafu(display("There is no backup named {backup}"))]
  BackupMissing {
    backtrace: Option<Backtrace>,
    backup: Backup,
  },
  #[snafu(display("There is no backup from the last two days. Run `./lab backup`."))]
  BackupOld { backtrace: Option<Backtrace> },
  #[snafu(display("Could not restore {backup}"))]
  BackupRestore {
    backtrace: Option<Backtrace>,
    backup: Backup,
    source: CommandError,
  },
  #[snafu(display(
    "Another `lab` command is still running in this folder. Try again when it’s done."
  ))]
  Busy { backtrace: Option<Backtrace> },
  #[snafu(transparent)]
  Command {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Could not ask you to confirm. Add `--yes` to go on without asking."))]
  DeleteAsk {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Nothing was deleted"))]
  DeleteCanceled { backtrace: Option<Backtrace> },
  #[snafu(display("The disk is full. Free up some space, then run `./lab restart`."))]
  DiskFull {
    backtrace: Option<Backtrace>,
    #[snafu(source(from(Error, Box::new)))]
    source: Box<Error>,
  },
  #[snafu(display(
    "You don’t have permission to use Docker. Run `sudo usermod -aG docker $USER`, then sign out of this computer and in again."
  ))]
  DockerDenied { backtrace: Option<Backtrace> },
  #[snafu(display("Lab needs Docker. Install it from https://docs.docker.com/get-docker"))]
  DockerMissing {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Docker is not running. Start it and try again."))]
  DockerStopped { backtrace: Option<Backtrace> },
  #[snafu(display("Could not download {name}. Try again later."))]
  Download {
    backtrace: Option<Backtrace>,
    name: String,
    source: CommandError,
  },
  #[snafu(display("This works only in the folder Lab is in, on the computer that runs it"))]
  Elsewhere { backtrace: Option<Backtrace> },
  #[snafu(transparent)]
  Filesystem {
    backtrace: Option<Backtrace>,
    source: FilesystemError,
  },
  #[snafu(display("Could not find the folder Lab is in"))]
  Folder {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Lab is in a folder with a name that isn’t text"))]
  FolderName { backtrace: Option<Backtrace> },
  #[snafu(display("Could not find your home folder"))]
  Home { backtrace: Option<Backtrace> },
  #[snafu(display("There is no Lab at {origin}"))]
  LabMissing {
    backtrace: Option<Backtrace>,
    origin: Origin,
  },
  #[snafu(display("This needs a newer Lab. Update the one you’re signed in to."))]
  LabOld { backtrace: Option<Backtrace> },
  #[snafu(display("Only local models can be tested"))]
  ModelHosted { backtrace: Option<Backtrace> },
  #[snafu(display(
    "No model is connected. Run `{Program} providers connect local` to use your own, or `{Program} providers --all` for others."
  ))]
  ModelMissing { backtrace: Option<Backtrace> },
  #[snafu(display("Lab is not running. Start it with `./lab start`."))]
  NotRunning { backtrace: Option<Backtrace> },
  #[snafu(transparent)]
  Origin {
    backtrace: Option<Backtrace>,
    source: OriginError,
  },
  #[snafu(display("People sign in to this Lab with Google, not a password"))]
  PasswordsOff { backtrace: Option<Backtrace> },
  #[snafu(display("{email} isn’t in that list. Run `{Program} people` to see who is."))]
  PersonMissing {
    backtrace: Option<Backtrace>,
    email: String,
  },
  #[snafu(display("Found {count} problem{}", if *count == 1 { "" } else { "s" }))]
  Problems {
    backtrace: Option<Backtrace>,
    count: usize,
  },
  #[snafu(display(
    "{profile} isn’t running. Run `./lab start` to start it, or `./lab {} off` to do without it.",
    profile.command()
  ))]
  ProfileDown {
    backtrace: Option<Backtrace>,
    profile: Profile,
  },
  #[snafu(display(
    "{profile} did not start. Run `./lab start` to try again, or `./lab {} off` to do without it.",
    profile.command()
  ))]
  ProfileStart {
    backtrace: Option<Backtrace>,
    profile: Profile,
    source: CommandError,
  },
  #[snafu(display(
    "There is no provider named {id}. Run `{Program} providers --all` to see them."
  ))]
  ProviderMissing {
    backtrace: Option<Backtrace>,
    id: String,
  },
  #[snafu(display("Could not reach Lab"))]
  Request {
    backtrace: Option<Backtrace>,
    source: ureq::Error,
  },
  #[snafu(display("Lab sent something unexpected"))]
  Response {
    backtrace: Option<Backtrace>,
    source: serde_json::Error,
  },
  #[snafu(display("{message}"))]
  Server {
    backtrace: Option<Backtrace>,
    message: String,
  },
  #[snafu(display("Lab sent something that isn’t text"))]
  ServerDecode {
    backtrace: Option<Backtrace>,
    source: FromUtf8Error,
  },
  #[snafu(display("Could not talk to Lab"))]
  ServerRead {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Lab could not check who runs this command. See why with `./lab logs`."))]
  SessionLost { backtrace: Option<Backtrace> },
  #[snafu(display("{path} has no {name}"))]
  SettingMissing {
    backtrace: Option<Backtrace>,
    name: &'static str,
    path: Utf8PathBuf,
  },
  #[snafu(display(
    "{path} is missing. It holds Lab’s settings and secrets, so put it back from a copy, such as the one you keep with your backups."
  ))]
  SettingsMissing {
    backtrace: Option<Backtrace>,
    path: Utf8PathBuf,
  },
  #[snafu(display(
    "This is already the `lab` of the Lab in this folder, so you don’t have to sign in"
  ))]
  SignInHere { backtrace: Option<Backtrace> },
  #[snafu(display("You’re signed out here, but Lab could not end your session"))]
  SignOut {
    backtrace: Option<Backtrace>,
    #[snafu(source(from(Error, Box::new)))]
    source: Box<Error>,
  },
  #[snafu(display("You’re signed out. Run `lab sign-in` to sign in again."))]
  SignedOut { backtrace: Option<Backtrace> },
  #[snafu(display("Only {gigabytes} GB of disk space is left"))]
  SpaceLow {
    backtrace: Option<Backtrace>,
    gigabytes: u64,
  },
  #[snafu(display("Could not read how much disk space is left from `{report}`"))]
  SpaceRead {
    backtrace: Option<Backtrace>,
    report: String,
  },
  #[snafu(display("Lab did not start. The end of its log is above."))]
  Start {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Could not read what you typed"))]
  Stdin {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Could not write to the terminal"))]
  Stdout {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display(
    "Could not go back to Lab {previous}, so Lab is off. Run `./lab start` to try again, or `./lab update {version}` to stay on {version}."
  ))]
  UndoFailed {
    backtrace: Option<Backtrace>,
    previous: Version,
    #[snafu(source(from(Error, Box::new)))]
    source: Box<Error>,
    version: Version,
  },
  #[snafu(display(
    "Going back to Lab {previous} was interrupted. Run `./lab start` to finish it."
  ))]
  UndoUnfinished {
    backtrace: Option<Backtrace>,
    previous: Version,
  },
  #[snafu(display("Could not make a last backup. To go on without one, add `--no-backup`."))]
  UninstallBackup {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Could not back Lab up, so it wasn’t updated. The reason is above."))]
  UpdateBackup {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display(
    "Could not find the backup that was made before the update, so Lab wasn’t updated"
  ))]
  UpdateBackupMissing { backtrace: Option<Backtrace> },
  #[snafu(display(
    "Lab {version} did not start. The reason is above. To go back to {previous} as it was before the update, run `./lab update {previous}`."
  ))]
  UpdateStuck {
    backtrace: Option<Backtrace>,
    previous: Version,
    version: Version,
  },
  #[snafu(display(
    "Lab {version} did not start, so you are back on {previous} with everything as it was. The reason is above."
  ))]
  UpdateUndone {
    backtrace: Option<Backtrace>,
    previous: Version,
    version: Version,
  },
  #[snafu(display(
    "The update to Lab {version} was interrupted. Run `./lab start` to finish it, or `./lab update {previous}` to go back."
  ))]
  UpdateUnfinished {
    backtrace: Option<Backtrace>,
    previous: Version,
    version: Version,
  },
  #[snafu(transparent)]
  Version {
    backtrace: Option<Backtrace>,
    source: VersionError,
  },
  #[snafu(display("Could not find the latest version at {address}"))]
  VersionAddress {
    address: String,
    backtrace: Option<Backtrace>,
  },
  #[snafu(display(
    "Lab {running} is still running, because the update to {version} was interrupted. Run `./lab start` to finish it."
  ))]
  VersionBehind {
    backtrace: Option<Backtrace>,
    running: Version,
    version: Version,
  },
  #[snafu(display("Could not find the latest version"))]
  VersionLatest {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
}

impl Error {
  pub(crate) fn after<T>(self, recovery: Result) -> Result<T> {
    match recovery {
      Err(err) => {
        self.report();
        Err(err)
      }
      Ok(()) => Err(self),
    }
  }

  pub(crate) fn explain(self) -> Self {
    if !Installation::exists() {
      return self;
    }

    let folder = match Docker::folder() {
      Err(err) => return err,
      Ok(folder) => folder,
    };

    let full = Installation::load()
      .and_then(|installation| Disk::measure(&installation, &folder))
      .is_ok_and(|disk| disk.is_full());

    if full {
      return error::DiskFull.into_error(self);
    }

    self
  }

  fn print(&self, kind: &str) {
    eprintln!("{kind}: {}", Visible(&self.to_string()));

    for cause in self.iter_chain().skip(1) {
      eprintln!("  {}", Visible(&cause.to_string()));
    }

    if let Some(backtrace) = ErrorCompat::backtrace(self)
      && backtrace.status() == BacktraceStatus::Captured
    {
      eprintln!("{backtrace}");
    }
  }

  pub(crate) fn report(&self) {
    self.print("error");
  }

  pub(crate) fn server(stderr: Vec<u8>) -> Self {
    match String::from_utf8(stderr) {
      Err(source) => error::ServerDecode.into_error(source),
      Ok(message) => {
        let message = message.trim();

        error::Server {
          message: message.strip_prefix("error: ").unwrap_or(message),
        }
        .build()
      }
    }
  }

  pub(crate) fn warn(&self) {
    self.print("warning");
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn problems() {
    #[track_caller]
    fn case(count: usize, expected: &str) {
      assert_eq!(error::Problems { count }.build().to_string(), expected);
    }

    case(1, "Found 1 problem");
    case(2, "Found 2 problems");
  }
}
