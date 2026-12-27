use super::*;

pub(crate) fn tempdir() -> (TempDir, Utf8PathBuf) {
  let tempdir = TempDir::new().unwrap();

  let path = Utf8Path::from_path(tempdir.path())
    .unwrap()
    .canonicalize_utf8()
    .unwrap();

  (tempdir, path)
}
