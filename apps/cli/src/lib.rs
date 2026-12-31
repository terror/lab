use {
  self::{
    account::Account,
    answer_event::AnswerEvent,
    answer_events::AnswerEvents,
    api::{Api, agent},
    arguments::Arguments,
    backup::Backup,
    backup_error::BackupError,
    catalog::Catalog,
    chat::Chat,
    chat_match::ChatMatch,
    check::Check,
    command_error::CommandError,
    command_ext::CommandExt,
    count::Count,
    date::Date,
    disk::Disk,
    docker::Docker,
    dollars::Dollars,
    dollars_error::DollarsError,
    entry::Entry,
    entry_page::EntryPage,
    error::Error,
    field::Field,
    filesystem_error::FilesystemError,
    functions::{confirm, random, secret},
    grouped::Grouped,
    help::Help,
    id::Id,
    id_error::IdError,
    installation::Installation,
    invite::Invite,
    kind::Kind,
    lab::Lab,
    model::Model,
    model_key::ModelKey,
    model_key_error::ModelKeyError,
    operation::Operation,
    operations::Operations,
    origin::Origin,
    origin_error::OriginError,
    pair::Pair,
    parameter::Parameter,
    password_link::PasswordLink,
    people::People,
    person::Person,
    place::Place,
    profile::Profile,
    program::Program,
    provider::Provider,
    removed_person::RemovedPerson,
    segment::Segment,
    session::Session,
    settings::Settings,
    subcommand::Subcommand,
    table::Table,
    time::Time,
    toggle::Toggle,
    unfinished_update::UnfinishedUpdate,
    usage::Usage,
    usage_row::UsageRow,
    version::Version,
    version_error::VersionError,
    visible::Visible,
  },
  base64::prelude::{BASE64_URL_SAFE_NO_PAD, Engine as _},
  camino::{Utf8Path, Utf8PathBuf},
  clap::{ArgMatches, CommandFactory, FromArgMatches, Parser, ValueEnum, error::ErrorKind},
  jiff::{SignedDuration, Timestamp, ZonedDateTime, tz::TimeZone},
  serde::{
    Deserialize, Serialize,
    de::{DeserializeOwned, IgnoredAny},
  },
  serde_json::{Map, Value, json},
  serde_with::{DeserializeFromStr, SerializeDisplay},
  sha2::{Digest, Sha256},
  snafu::{ErrorCompat, IntoError, OptionExt as _, ResultExt, Snafu, ensure},
  std::{
    backtrace::{Backtrace, BacktraceStatus},
    collections::BTreeMap,
    env,
    fmt::{self, Display, Formatter},
    fs::{self, File, OpenOptions, Permissions, TryLockError},
    io::{self, BufRead, BufReader, IsTerminal, Lines, Read, Write},
    iter,
    ops::Add,
    os::unix::{
      fs::{OpenOptionsExt, PermissionsExt},
      process::CommandExt as _,
    },
    process::{self, Child, Command, ExitCode, ExitStatus, Stdio},
    str::FromStr,
    string::FromUtf8Error,
    sync::OnceLock,
    time::Duration,
  },
  strum::{EnumString, IntoStaticStr},
  unicode_width::UnicodeWidthStr,
  ureq::{
    Agent, Body, BodyReader, RequestBuilder,
    http::{Request, Response, StatusCode},
    tls::{RootCerts, TlsConfig},
    typestate::WithBody,
  },
};

#[macro_use]
mod macros;

mod account;
mod answer_event;
mod answer_events;
mod api;
mod arguments;
mod backup;
mod backup_error;
mod catalog;
mod chat;
mod chat_match;
mod check;
mod command_error;
mod command_ext;
mod count;
mod date;
mod disk;
mod docker;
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
mod kind;
mod lab;
mod model;
mod model_key;
mod model_key_error;
mod operation;
mod operations;
mod origin;
mod origin_error;
mod pair;
mod parameter;
mod password_link;
mod people;
mod person;
mod place;
mod profile;
mod program;
mod provider;
mod removed_person;
mod segment;
mod session;
mod settings;
mod subcommand;
mod table;
mod time;
mod toggle;
mod unfinished_update;
mod usage;
mod usage_row;
mod version;
mod version_error;
mod visible;

type Result<T = (), E = Error> = std::result::Result<T, E>;

pub fn run() -> ExitCode {
  match Arguments::run() {
    Err(err) => {
      err.explain().report();
      ExitCode::FAILURE
    }
    Ok(()) => ExitCode::SUCCESS,
  }
}
