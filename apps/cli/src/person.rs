use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Person {
  pub(crate) admin: bool,
  pub(crate) email: String,
  pub(crate) id: String,
  pub(crate) limit: Option<Dollars>,
  pub(crate) name: String,
  pub(crate) spent: Dollars,
  pub(crate) suspended: bool,
}

impl Person {
  pub(crate) fn access(&self) -> &'static str {
    if self.suspended {
      "Suspended"
    } else if self.admin {
      "Admin"
    } else {
      "Active"
    }
  }
}
