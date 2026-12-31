use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EntryPage {
  pub(crate) items: Vec<Entry>,
  pub(crate) next: Option<IgnoredAny>,
}
