use super::*;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Activity {
  #[default]
  Idle,
  Running,
  Waiting,
}
