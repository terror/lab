use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum FilesystemError {
  #[snafu(display("Could not use `{path}`"))]
  Io {
    path: Utf8PathBuf,
    source: io::Error,
  },
  #[snafu(display("`{path}` has a name that isn’t text"))]
  Name { path: Utf8PathBuf },
}
