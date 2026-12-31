use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum Error {
  #[snafu(display("There is no backup named {name}"))]
  BackupMissing {
    backtrace: Option<Backtrace>,
    name: String,
  },
  #[snafu(display("Could not restore {name}"))]
  BackupRestore {
    backtrace: Option<Backtrace>,
    name: String,
    source: CommandError,
  },
  #[snafu(transparent)]
  Command {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Could not download {name}. Try again later."))]
  Download {
    backtrace: Option<Backtrace>,
    name: String,
    source: CommandError,
  },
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
  #[snafu(display("Lab is not running. Start it with `./lab start`."))]
  NotRunning { backtrace: Option<Backtrace> },
  #[snafu(display("{path} has no {name}"))]
  SettingMissing {
    backtrace: Option<Backtrace>,
    name: &'static str,
    path: Utf8PathBuf,
  },
  #[snafu(display("Lab did not start. The end of its log is above."))]
  Start {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Could not write to the terminal"))]
  Stdout {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Could not ask you to confirm. Add `--yes` to go on without asking."))]
  UninstallAsk {
    backtrace: Option<Backtrace>,
    source: io::Error,
  },
  #[snafu(display("Could not make a last backup. To go on without one, run `./lab stop` first."))]
  UninstallBackup {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
  #[snafu(display("Nothing was deleted"))]
  UninstallCanceled { backtrace: Option<Backtrace> },
  #[snafu(display(
    "Lab {version} did not start, so you are back on {previous} with everything as it was. The reason is above."
  ))]
  UpdateUndone {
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
  #[snafu(display("Could not find the latest version"))]
  VersionLatest {
    backtrace: Option<Backtrace>,
    source: CommandError,
  },
}

impl Error {
  pub(crate) fn report(&self) {
    eprintln!("error: {self}");

    for cause in self.iter_chain().skip(1) {
      eprintln!("  {cause}");
    }

    if let Some(backtrace) = ErrorCompat::backtrace(self)
      && backtrace.status() == BacktraceStatus::Captured
    {
      eprintln!("{backtrace}");
    }
  }
}
