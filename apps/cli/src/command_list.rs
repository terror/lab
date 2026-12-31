use super::*;

#[derive(Deserialize)]
pub(crate) struct CommandList {
  pub(crate) commands: Vec<Value>,
  pub(crate) version: u32,
}
