use {
  self::{
    arguments::Arguments, command_error::CommandError, command_ext::CommandExt, error::Error,
    filesystem_error::FilesystemError, functions::secret, help::Help, installation::Installation,
    origin::Origin, origin_error::OriginError, profile::Profile, settings::Settings,
    subcommand::Subcommand, toggle::Toggle, version::Version, version_error::VersionError,
  },
  camino::{Utf8Path, Utf8PathBuf},
  clap::{CommandFactory, Parser, ValueEnum, error::ErrorKind},
  snafu::{ErrorCompat, OptionExt as _, ResultExt, Snafu, ensure},
  std::{
    backtrace::{Backtrace, BacktraceStatus},
    env,
    ffi::OsString,
    fmt::{self, Display, Formatter},
    fs::{self, File, OpenOptions, Permissions},
    io::{self, BufRead, BufReader, IsTerminal, Read, Write},
    os::unix::{
      fs::{OpenOptionsExt, PermissionsExt},
      process::CommandExt as _,
    },
    process::{Command, ExitCode, ExitStatus, Stdio},
    str::FromStr,
    string::FromUtf8Error,
  },
  strum::IntoStaticStr,
};

#[macro_use]
mod macros;

mod arguments;
mod command_error;
mod command_ext;
mod error;
mod filesystem;
mod filesystem_error;
mod functions;
mod help;
mod installation;
mod origin;
mod origin_error;
mod profile;
mod settings;
mod subcommand;
mod toggle;
mod version;
mod version_error;

type Result<T = (), E = Error> = std::result::Result<T, E>;

pub fn run() -> ExitCode {
  match Arguments::read().run() {
    Err(err) => {
      err.report();
      ExitCode::FAILURE
    }
    Ok(()) => ExitCode::SUCCESS,
  }
}
