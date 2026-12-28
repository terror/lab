use super::*;

#[derive(Serialize)]
pub(crate) struct ProgressEvent<'a> {
  pub(crate) id: &'a str,
  #[serde(flatten)]
  pub(crate) progress: Progress,
}

impl ProgressEvent<'_> {
  const NAME: &str = "lab:computer";

  pub(crate) fn emit(&self, window: &WebviewWindow) -> tauri::Result<()> {
    emit(window, Self::NAME, &serde_json::json!(self).to_string())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn serialize() {
    #[track_caller]
    fn case(progress: Progress, expected: serde_json::Value) {
      assert_eq!(
        serde_json::json!(ProgressEvent {
          id: "foo",
          progress,
        }),
        expected,
      );
    }

    case(
      Progress::ExitCode(1),
      serde_json::json!({ "exitCode": 1, "id": "foo" }),
    );

    case(
      Progress::Output(Base64(b"foo".into())),
      serde_json::json!({ "id": "foo", "output": "Zm9v" }),
    );
  }
}
