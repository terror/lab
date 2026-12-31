use super::*;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub(crate) enum AnswerEvent {
  Asking,
  Done,
  Failed { message: String },
  Text { text: String },
}
