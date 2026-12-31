use super::*;

#[derive(Deserialize)]
pub(crate) struct People {
  pub(crate) invites: Vec<Invite>,
  #[serde(rename = "people")]
  pub(crate) members: Vec<Person>,
  pub(crate) removed: Vec<RemovedPerson>,
}

impl People {
  pub(crate) fn change(api: &Api, id: &str, change: &Value) -> Result<Self> {
    api.patch(&format!("people/{id}"), change)
  }

  pub(crate) fn invite(&self, email: &str) -> Option<&Invite> {
    self
      .invites
      .iter()
      .find(|invite| invite.email.eq_ignore_ascii_case(email))
  }

  pub(crate) fn load(api: &Api) -> Result<Self> {
    api.get("people", &[])
  }

  pub(crate) fn person(&self, email: &str) -> Result<&Person> {
    self
      .members
      .iter()
      .find(|person| person.email.eq_ignore_ascii_case(email))
      .context(error::PersonMissing { email })
  }

  pub(crate) fn removed(&self, email: &str) -> Result<&RemovedPerson> {
    self
      .removed
      .iter()
      .find(|person| person.email.eq_ignore_ascii_case(email))
      .context(error::PersonMissing { email })
  }
}
