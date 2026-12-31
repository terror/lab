use super::*;

pub(crate) struct Folder {
  pub(crate) home: Utf8PathBuf,
  pub(crate) root: Utf8PathBuf,
}

impl Folder {
  const LIST_DEPTH: usize = 2;

  const SEARCH_FILE_BYTES: u64 = 5_000_000;

  pub(crate) fn current(&self, path: &str) -> ComputerResult<Option<Vec<u8>>> {
    match self.read(path, u64::MAX) {
      Err(ComputerError::Missing { .. }) => Ok(None),
      result => result.map(Some),
    }
  }

  pub(crate) fn list(&self, path: &str, limit: usize) -> ComputerResult<Listing> {
    let target = self.resolve(path)?;

    filesystem::symlink_metadata(&target)?;

    let entries = WalkBuilder::new(&target)
      .max_depth(Some(Self::LIST_DEPTH))
      .require_git(false)
      .sort_by_file_path(Path::cmp)
      .build()
      .flatten()
      .filter(|entry| entry.depth() > 0)
      .filter_map(|entry| {
        let path = Utf8Path::from_path(entry.path())?
          .strip_prefix(&target)
          .ok()?;

        let metadata = entry.metadata().ok()?;

        Some(vec![if metadata.is_dir() {
          format!("{path}/")
        } else {
          format!("{path} ({} bytes)", metadata.len())
        }])
      });

    Ok(Listing::new(entries, limit, Listing::TIME))
  }

  fn matches(&self, entry: &DirEntry, pattern: Option<&Regex>) -> Option<Vec<String>> {
    if !entry.file_type()?.is_file() {
      return None;
    }

    let full = Utf8Path::from_path(entry.path())?;

    let path = full.strip_prefix(&self.root).ok()?;

    let Some(pattern) = pattern else {
      return Some(vec![path.to_string()]);
    };

    if entry.metadata().ok()?.len() > Self::SEARCH_FILE_BYTES {
      return None;
    }

    Some(
      fs::read_to_string(full)
        .ok()?
        .lines()
        .enumerate()
        .filter(|(_index, line)| pattern.is_match(line))
        .map(|(index, line)| LineMatch { index, line, path }.to_string())
        .collect(),
    )
  }

  pub(crate) fn read(&self, path: &str, limit: u64) -> ComputerResult<Vec<u8>> {
    let target = self.resolve(path)?;

    let metadata = filesystem::metadata_opt(&target)?.context(computer_error::Missing { path })?;

    ensure! {
      metadata.is_file(),
      computer_error::NotFile { path },
    }

    Ok(filesystem::read_prefix(&target, limit)?)
  }

  pub(crate) fn replace(&self, path: &str, before: Option<&[u8]>, after: &[u8]) -> ComputerResult {
    ensure! {
      self.current(path)?.as_deref() == before,
      computer_error::Changed { path },
    }

    self.write(path, after)
  }

  pub(crate) fn resolve(&self, path: &str) -> ComputerResult<Utf8PathBuf> {
    ensure! {
      filesystem::metadata_opt(&self.root)?.is_some(),
      computer_error::MissingFolder { path: &self.root },
    }

    let full = match path.strip_prefix("~/") {
      Some(rest) => self.home.join(rest),
      None => self.root.join(path),
    };

    for ancestor in full.ancestors() {
      if filesystem::symlink_metadata_opt(ancestor)?.is_none() {
        continue;
      }

      let missing = full.strip_prefix(ancestor).unwrap();

      let mut resolved = filesystem::canonicalize(ancestor)?;

      ensure! {
        resolved.starts_with(&self.root)
          && missing
            .components()
            .all(|component| matches!(component, Utf8Component::Normal(_))),
        computer_error::Outside { path },
      }

      resolved.extend(missing);

      return Ok(resolved);
    }

    computer_error::Outside { path }.fail()
  }

  pub(crate) fn search(
    &self,
    path: &str,
    pattern: Option<&str>,
    glob: Option<&str>,
    limit: usize,
    time: Duration,
  ) -> ComputerResult<Listing> {
    let target = self.resolve(path)?;

    filesystem::symlink_metadata(&target)?;

    let pattern = pattern
      .map(|pattern| Regex::new(pattern).context(computer_error::Pattern { pattern }))
      .transpose()?;

    let mut builder = WalkBuilder::new(&target);

    builder
      .filter_entry(|entry| entry.file_name() != ".git")
      .hidden(false)
      .require_git(false)
      .sort_by_file_path(Path::cmp);

    if let Some(glob) = glob {
      builder.overrides(
        OverrideBuilder::new(&target)
          .add(glob)
          .and_then(|overrides| overrides.build())
          .context(computer_error::Glob { glob })?,
      );
    }

    let matches = builder
      .build()
      .flatten()
      .map(|entry| self.matches(&entry, pattern.as_ref()).unwrap_or_default());

    Ok(Listing::new(matches, limit, time))
  }

  pub(crate) fn write(&self, path: &str, contents: &[u8]) -> ComputerResult {
    let target = self.resolve(path)?;

    if let Some(parent) = target.parent() {
      filesystem::create_dir_all(parent)?;
    }

    filesystem::write(&target, contents)?;

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use {super::*, std::os::unix::fs::symlink};

  #[test]
  fn files_are_written_and_read() {
    let (_tempdir, folder) = folder();

    folder.write("foo/bar", b"baz").unwrap();

    assert_eq!(folder.read("foo/bar", 2).unwrap(), b"ba");
    assert_eq!(folder.read("~/root/foo/bar", 9).unwrap(), b"baz");

    assert_eq!(
      folder.read("bar", 9).unwrap_err().to_string(),
      "no file at `bar`"
    );

    assert_eq!(
      folder.read("foo", 9).unwrap_err().to_string(),
      "`foo` is not a file"
    );
  }

  fn folder() -> (TempDir, Folder) {
    let (tempdir, home) = tempdir();

    let root = home.join("root");

    fs::create_dir(&root).unwrap();

    (tempdir, Folder { home, root })
  }

  #[test]
  fn list_leaves_out_hidden_and_ignored_files() {
    let (_tempdir, folder) = folder();

    folder.write(".gitignore", b"baz").unwrap();
    folder.write("bar/foo/qux", b"").unwrap();
    folder.write("baz", b"").unwrap();
    folder.write("foo", b"bar").unwrap();

    assert_eq!(
      folder.list(".", 2).unwrap(),
      Listing {
        lines: vec!["bar/".into(), "bar/foo/".into()],
        more: true,
      }
    );

    assert_eq!(
      folder.list(".", 3).unwrap(),
      Listing {
        lines: vec!["bar/".into(), "bar/foo/".into(), "foo (3 bytes)".into()],
        more: false,
      }
    );
  }

  #[test]
  fn missing_folder_is_named() {
    let (_tempdir, folder) = folder();

    fs::remove_dir(&folder.root).unwrap();

    assert_eq!(
      folder.write("foo", b"bar").unwrap_err().to_string(),
      format!(
        "the folder `{}` Lab can use on this Mac is gone, so ask the user to choose another",
        folder.root,
      ),
    );
  }

  #[test]
  fn paths_stay_inside_the_folder() {
    #[track_caller]
    fn case(folder: &Folder, path: &str) {
      assert_eq!(
        folder.write(path, b"foo").unwrap_err().to_string(),
        format!("`{path}` is outside the folder Lab can use on this Mac")
      );
    }

    let (_tempdir, folder) = folder();

    symlink(&folder.home, folder.root.join("bar")).unwrap();

    case(&folder, "../foo");
    case(&folder, "/foo");
    case(&folder, "bar/foo");
    case(&folder, "baz/../../foo");
    case(&folder, "~/foo");

    symlink(folder.home.join("foo"), folder.root.join("baz")).unwrap();

    assert_eq!(
      folder.write("baz", b"foo").unwrap_err().to_string(),
      format!("I/O error at `{}`", folder.root.join("baz")),
    );

    assert!(!folder.home.join("foo").exists());
  }

  #[test]
  fn replace_leaves_changed_files_alone() {
    let (_tempdir, folder) = folder();

    folder.replace("foo", None, b"bar").unwrap();
    folder.replace("foo", Some(b"bar"), b"baz").unwrap();

    assert_eq!(
      folder
        .replace("foo", Some(b"bar"), b"qux")
        .unwrap_err()
        .to_string(),
      "`foo` changed while the user was deciding, so read it again",
    );

    assert_eq!(folder.current("foo").unwrap(), Some(b"baz".into()));
  }

  #[test]
  fn search_finds_lines_and_files() {
    #[track_caller]
    fn case(folder: &Folder, pattern: Option<&str>, glob: Option<&str>, expected: &[&str]) {
      assert_eq!(
        folder.search(".", pattern, glob, 9, Listing::TIME).unwrap(),
        Listing {
          lines: expected.iter().map(ToString::to_string).collect(),
          more: false,
        }
      );
    }

    let (_tempdir, folder) = folder();

    folder.write(".git/foo", b"foo").unwrap();
    folder.write(".gitignore", b"qux").unwrap();
    folder.write("bar/foo.rs", b"bar\nfoo").unwrap();
    folder.write("baz.ts", b"foo\xff").unwrap();
    folder.write("foo.ts", b"foo").unwrap();
    folder.write("qux/foo.ts", b"foo").unwrap();

    case(
      &folder,
      Some("^fo+$"),
      None,
      &["bar/foo.rs:2: foo", "foo.ts:1: foo"],
    );

    case(&folder, Some("foo"), Some("*.ts"), &["foo.ts:1: foo"]);
    case(&folder, None, Some("foo.*"), &["bar/foo.rs", "foo.ts"]);

    assert_eq!(
      folder
        .search(".", Some("("), None, 9, Listing::TIME)
        .unwrap_err()
        .to_string(),
      "`(` is not a regular expression"
    );
  }

  #[test]
  fn search_stops_when_nothing_matches() {
    let (_tempdir, folder) = folder();

    folder.write("foo", b"bar").unwrap();

    assert_eq!(
      folder
        .search(".", None, Some("baz"), 1, Duration::ZERO)
        .unwrap(),
      Listing {
        lines: Vec::new(),
        more: true,
      },
    );
  }
}
