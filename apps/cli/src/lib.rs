use {
  self::{
    answer_event::AnswerEvent,
    answer_events::AnswerEvents,
    api::{Api, agent},
    arguments::Arguments,
    backup::Backup,
    backup_error::BackupError,
    catalog::Catalog,
    chat::Chat,
    chat_match::ChatMatch,
    command_error::CommandError,
    command_ext::CommandExt,
    count::Count,
    date::Date,
    dollars::Dollars,
    dollars_error::DollarsError,
    entry::Entry,
    entry_page::EntryPage,
    error::Error,
    field::Field,
    filesystem_error::FilesystemError,
    functions::secret,
    grouped::Grouped,
    help::Help,
    id::Id,
    id_error::IdError,
    installation::Installation,
    invite::Invite,
    model::Model,
    model_key::ModelKey,
    model_key_error::ModelKeyError,
    origin::Origin,
    origin_error::OriginError,
    password_link::PasswordLink,
    people::People,
    person::Person,
    profile::Profile,
    provider::Provider,
    removed_person::RemovedPerson,
    segment::Segment,
    session::Session,
    settings::Settings,
    subcommand::Subcommand,
    table::Table,
    task::Task,
    task_response::TaskResponse,
    time::Time,
    toggle::Toggle,
    usage::Usage,
    usage_row::UsageRow,
    version::Version,
    version_error::VersionError,
  },
  camino::{Utf8Path, Utf8PathBuf},
  clap::{CommandFactory, Parser, ValueEnum, error::ErrorKind},
  jiff::{SignedDuration, Timestamp, ZonedDateTime, tz::TimeZone},
  serde::{
    Deserialize, Serialize,
    de::{DeserializeOwned, IgnoredAny},
  },
  serde_json::{Value, json},
  snafu::{ErrorCompat, IntoError, OptionExt as _, ResultExt, Snafu, ensure},
  std::{
    backtrace::{Backtrace, BacktraceStatus},
    collections::BTreeMap,
    env,
    fmt::{self, Display, Formatter},
    fs::{self, File, OpenOptions, Permissions},
    io::{self, BufRead, BufReader, IsTerminal, Lines, Read, Write},
    iter,
    ops::Add,
    os::unix::{
      fs::{OpenOptionsExt, PermissionsExt},
      process::CommandExt as _,
    },
    process::{Child, Command, ExitCode, ExitStatus, Stdio},
    str::FromStr,
    string::FromUtf8Error,
    time::Duration,
  },
  strum::IntoStaticStr,
  unicode_width::UnicodeWidthStr,
  ureq::{Agent, Body, BodyReader, RequestBuilder, http::Response, typestate::WithBody},
};

#[macro_use]
mod macros;

mod answer_event;
mod answer_events;
mod api;
mod arguments;
mod backup;
mod backup_error;
mod catalog;
mod chat;
mod chat_match;
mod command_error;
mod command_ext;
mod count;
mod date;
mod dollars;
mod dollars_error;
mod entry;
mod entry_page;
mod error;
mod field;
mod filesystem;
mod filesystem_error;
mod functions;
mod grouped;
mod help;
mod id;
mod id_error;
mod installation;
mod invite;
mod model;
mod model_key;
mod model_key_error;
mod origin;
mod origin_error;
mod password_link;
mod people;
mod person;
mod profile;
mod provider;
mod removed_person;
mod segment;
mod session;
mod settings;
mod subcommand;
mod table;
mod task;
mod task_response;
mod time;
mod toggle;
mod usage;
mod usage_row;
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
