use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Usage {
  pub(crate) models: Vec<UsageRow>,
  pub(crate) summary: Option<UsageRow>,
}
