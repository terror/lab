use super::*;

#[derive(Deserialize)]
pub(crate) struct People {
  #[serde(rename = "people")]
  pub(crate) members: Vec<Person>,
}
