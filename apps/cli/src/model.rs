use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Model {
  pub(crate) context_window: u64,
  #[serde(flatten)]
  pub(crate) key: ModelKey,
  pub(crate) name: String,
}
