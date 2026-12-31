use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RemovedPerson {
  pub(crate) deletes_at: Timestamp,
  pub(crate) email: String,
  pub(crate) id: String,
  pub(crate) name: String,
}

impl RemovedPerson {
  pub(crate) fn deleted_on(&self) -> Date {
    Date(self.deletes_at.to_zoned_datetime(TimeZone::system()))
  }
}
