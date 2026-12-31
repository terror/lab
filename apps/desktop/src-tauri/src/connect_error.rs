use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum ConnectError {
  #[snafu(transparent)]
  Computer { source: ComputerError },
  #[snafu(display("failed to deserialize server at `{path}`"))]
  Deserialize {
    path: DisplayPath,
    source: serde_json::Error,
  },
  #[snafu(display("only Lab itself can change the server"))]
  Elsewhere,
  #[snafu(transparent)]
  Filesystem { source: FilesystemError },
  #[snafu(transparent)]
  Relaunch { source: tauri_plugin_updater::Error },
  #[snafu(transparent)]
  Server { source: ServerError },
  #[snafu(transparent)]
  Tauri { source: tauri::Error },
}

impl Serialize for ConnectError {
  fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
    if let Self::Server { source } = self {
      return serializer.collect_str(source);
    }

    eprintln!("error: failed to connect: {self}");

    serializer.serialize_str("Couldn’t save the address. Try again.")
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn serialize() {
    #[track_caller]
    fn case(error: ConnectError, expected: &str) {
      assert_eq!(serde_json::to_value(error).unwrap(), expected);
    }

    case(
      ServerError::Incomplete.into(),
      "Enter an address such as lab.example.com",
    );

    case(
      ConnectError::Elsewhere,
      "Couldn’t save the address. Try again.",
    );
  }
}
