use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Invite {
  pub(crate) email: String,
  pub(crate) id: Id,
}
