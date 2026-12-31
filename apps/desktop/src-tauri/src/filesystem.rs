use super::*;

pub(crate) fn canonicalize(path: &Utf8Path) -> FilesystemResult<Utf8PathBuf> {
  path
    .canonicalize_utf8()
    .context(filesystem_error::Io { path })
}

pub(crate) fn create_dir_all(path: &Utf8Path) -> FilesystemResult {
  fs::create_dir_all(path).context(filesystem_error::Io { path })
}

pub(crate) fn metadata_opt(path: &Utf8Path) -> FilesystemResult<Option<Metadata>> {
  optional(path, fs::metadata(path))
}

fn optional<T>(path: &Utf8Path, result: io::Result<T>) -> FilesystemResult<Option<T>> {
  match result {
    Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
    result => result.map(Some).context(filesystem_error::Io { path }),
  }
}

pub(crate) fn read_prefix(path: &Utf8Path, limit: u64) -> FilesystemResult<Vec<u8>> {
  let mut contents = Vec::new();

  File::open(path)
    .and_then(|file| file.take(limit).read_to_end(&mut contents))
    .context(filesystem_error::Io { path })?;

  Ok(contents)
}

pub(crate) fn read_to_string_opt(path: &Utf8Path) -> FilesystemResult<Option<String>> {
  optional(path, fs::read_to_string(path))
}

pub(crate) fn remove_file_opt(path: &Utf8Path) -> FilesystemResult {
  optional(path, fs::remove_file(path)).map(Option::unwrap_or_default)
}

pub(crate) fn rename(from: &Utf8Path, to: &Utf8Path) -> FilesystemResult {
  fs::rename(from, to).context(filesystem_error::Io { path: to })
}

pub(crate) fn replace(path: &Utf8Path, contents: impl AsRef<[u8]>) -> FilesystemResult {
  if let Some(dir) = path.parent() {
    create_dir_all(dir)?;
  }

  let temporary = path.with_extension("tmp");

  write(&temporary, contents)?;

  rename(&temporary, path)
}

pub(crate) fn symlink_metadata(path: &Utf8Path) -> FilesystemResult<Metadata> {
  path
    .symlink_metadata()
    .context(filesystem_error::Io { path })
}

pub(crate) fn symlink_metadata_opt(path: &Utf8Path) -> FilesystemResult<Option<Metadata>> {
  optional(path, path.symlink_metadata())
}

pub(crate) fn write(path: &Utf8Path, contents: impl AsRef<[u8]>) -> FilesystemResult {
  fs::write(path, contents).context(filesystem_error::Io { path })
}
