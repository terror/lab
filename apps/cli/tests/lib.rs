use {
  std::{
    fs::{self, Permissions},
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
mod computer;
mod help;
mod offline;
mod restore;
mod searxng;
mod start;
mod test;
mod uninstall;
mod update;
