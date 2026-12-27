use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum FilesystemError {
  #[snafu(display("I/O error at `{path}`"))]
  Io {
    path: DisplayPath,
    source: io::Error,
  },
}
