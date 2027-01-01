use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum AskError {
  #[snafu(transparent)]
  Computer { source: ComputerError },
  #[snafu(display("failed to deserialize the ask shortcut at `{path}`"))]
  Deserialize {
    path: DisplayPath,
    source: serde_json::Error,
  },
  #[snafu(transparent)]
  Filesystem { source: FilesystemError },
  #[snafu(transparent)]
  Shortcut {
    source: tauri_plugin_global_shortcut::Error,
  },
}

impl Serialize for AskError {
  fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.collect_str(self)
  }
}
