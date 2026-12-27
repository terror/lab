use super::*;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Progress {
  ExitCode(i32),
  Output(Base64),
}
