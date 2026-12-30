use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum ComputerError {
  #[snafu(display("`{path}` changed while the user was deciding, so read it again"))]
  Changed { path: DisplayPath },
  #[snafu(display("the user declined this on their Mac, so ask what they want instead"))]
  Declined,
  #[snafu(display("failed to deserialize settings at `{path}`"))]
  DeserializeSettings {
    path: DisplayPath,
    source: serde_json::Error,
  },
  #[snafu(transparent)]
  Filesystem { source: FilesystemError },
  #[snafu(display("`{glob}` is not a file name pattern"))]
  Glob { glob: String, source: ignore::Error },
  #[snafu(display("no file at `{path}`"))]
  Missing { path: DisplayPath },
  #[snafu(display(
    "the folder `{path}` Lab can use on this Mac is gone, so ask the user to choose another"
  ))]
  MissingFolder { path: DisplayPath },
  #[snafu(display("`{path}` is not a file"))]
  NotFile { path: DisplayPath },
  #[snafu(display("this Mac has not been set up for Lab"))]
  Off,
  #[snafu(display("`{path}` is outside the folder Lab can use on this Mac"))]
  Outside { path: DisplayPath },
  #[snafu(display("`{pattern}` is not a regular expression"))]
  Pattern {
    pattern: String,
    source: regex::Error,
  },
  #[snafu(display("failed to run the command"))]
  Run { source: io::Error },
  #[snafu(transparent)]
  Tauri { source: tauri::Error },
  #[snafu(display("path is not valid Unicode"))]
  Unicode,
}

impl ComputerError {
  fn message(&self) -> String {
    iter::successors(Some(self as &dyn std::error::Error), |error| error.source())
      .map(ToString::to_string)
      .collect::<Vec<String>>()
      .join(": ")
  }
}

impl Serialize for ComputerError {
  fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
    #[derive(Serialize)]
    struct Failure {
      message: String,
      missing: bool,
    }

    Failure {
      message: self.message(),
      missing: matches!(self, Self::Missing { .. }),
    }
    .serialize(serializer)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn serialize() {
    #[track_caller]
    fn case(error: ComputerError, expected: serde_json::Value) {
      assert_eq!(serde_json::to_value(error).unwrap(), expected);
    }

    case(
      ComputerError::Missing { path: "foo".into() },
      serde_json::json!({ "message": "no file at `foo`", "missing": true }),
    );

    case(
      FilesystemError::Io {
        path: "foo".into(),
        source: io::Error::other("bar"),
      }
      .into(),
      serde_json::json!({ "message": "I/O error at `foo`: bar", "missing": false }),
    );
  }
}
