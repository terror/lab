use {
  std::{
    fs::{self, File, Permissions},
    os::unix::fs::PermissionsExt,
    path::PathBuf,
    process::{Command, Stdio},
    str,
    sync::Mutex,
  },
  tempfile::TempDir,
  test::Test,
};

mod address;
mod causes;
mod computer;
mod help;
mod lock;
mod offline;
mod restart;
mod restore;
mod searxng;
mod start;
mod stop;
mod test;
mod uninstall;
mod update;
