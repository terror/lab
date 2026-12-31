use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Chat {
  pub(crate) id: Id,
  pub(crate) running: bool,
  pub(crate) title: Option<String>,
  pub(crate) unread: bool,
  pub(crate) waiting: bool,
}

impl Chat {
  pub(crate) const UNTITLED: &str = "New chat";

  pub(crate) fn state(&self) -> &'static str {
    if self.waiting {
      "Asking"
    } else if self.running {
      "Answering"
    } else if self.unread {
      "New"
    } else {
      ""
    }
  }
}
