use super::*;

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "UPPERCASE")]
pub(crate) enum Method {
  Delete,
  Get,
  Patch,
  Post,
  Put,
}
