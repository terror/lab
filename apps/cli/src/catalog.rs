use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Catalog {
  pub(crate) default: Option<ModelKey>,
  pub(crate) models: Vec<Model>,
}
