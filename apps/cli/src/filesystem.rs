use super::*;

type FilesystemResult<T = ()> = Result<T, FilesystemError>;

pub(crate) fn copy(from: &Utf8Path, to: &Utf8Path) -> FilesystemResult {
  fs::copy(from, to).context(filesystem_error::Io { path: from })?;

  Ok(())
}

pub(crate) fn create_dir_all(path: &Utf8Path) -> FilesystemResult {
  fs::create_dir_all(path).context(filesystem_error::Io { path })
}

pub(crate) fn make_executable(path: &Utf8Path) -> FilesystemResult {
  fs::set_permissions(path, Permissions::from_mode(0o755)).context(filesystem_error::Io { path })
}

pub(crate) fn names(directory: &Utf8Path) -> FilesystemResult<Vec<String>> {
  let mut names = Vec::new();

  for entry in fs::read_dir(directory).context(filesystem_error::Io { path: directory })? {
    let name = entry
      .context(filesystem_error::Io { path: directory })?
      .file_name()
      .into_string()
      .ok()
      .context(filesystem_error::Name { path: directory })?;

    names.push(name);
  }

  names.sort();

  Ok(names)
}

pub(crate) fn read_to_string(path: &Utf8Path) -> FilesystemResult<String> {
  fs::read_to_string(path).context(filesystem_error::Io { path })
}

pub(crate) fn read_to_string_opt(path: &Utf8Path) -> FilesystemResult<Option<String>> {
  match fs::read_to_string(path) {
    Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
    result => result.map(Some).context(filesystem_error::Io { path }),
  }
}

pub(crate) fn remove_file_opt(path: &Utf8Path) -> FilesystemResult {
  match fs::remove_file(path) {
    Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
    result => result.context(filesystem_error::Io { path }),
  }
}

pub(crate) fn rename(from: &Utf8Path, to: &Utf8Path) -> FilesystemResult {
  fs::rename(from, to).context(filesystem_error::Io { path: from })
}

pub(crate) fn replace(from: &Utf8Path, to: &Utf8Path) -> FilesystemResult {
  let new = Utf8PathBuf::from(format!("{to}.tmp"));

  copy(from, &new)?;
  sync(&new)?;
  rename(&new, to)
}

pub(crate) fn save(path: &Utf8Path, contents: &str) -> FilesystemResult {
  let new = Utf8PathBuf::from(format!("{path}.new"));

  remove_file_opt(&new)?;

  OpenOptions::new()
    .create_new(true)
    .mode(0o600)
    .write(true)
    .open(&new)
    .and_then(|mut file| {
      file.write_all(contents.as_bytes())?;
      file.sync_all()
    })
    .context(filesystem_error::Io { path: &new })?;

  rename(&new, path)?;

  if let Some(directory) = path.parent() {
    sync(directory).ok();
  }

  Ok(())
}

pub(crate) fn sync(path: &Utf8Path) -> FilesystemResult {
  File::open(path)
    .and_then(|file| file.sync_all())
    .context(filesystem_error::Io { path })
}

pub(crate) fn try_lock(directory: &Utf8Path) -> FilesystemResult<Option<File>> {
  let file = File::open(directory).context(filesystem_error::Io { path: directory })?;

  match file.try_lock() {
    Err(TryLockError::WouldBlock) => Ok(None),
    Err(TryLockError::Error(_)) | Ok(()) => Ok(Some(file)),
  }
}

pub(crate) fn write(path: &Utf8Path, contents: &str) -> FilesystemResult {
  fs::write(path, contents).context(filesystem_error::Io { path })
}
