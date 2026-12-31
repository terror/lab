use super::*;

#[derive(Deserialize)]
pub(crate) struct Person {
  pub(crate) spent: Dollars,
}
