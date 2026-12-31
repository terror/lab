use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ChatMatch {
  pub(crate) id: Id,
  pub(crate) snippet: Option<Vec<Segment>>,
  pub(crate) title: Option<String>,
}

impl ChatMatch {
  const LENGTH: usize = 80;

  pub(crate) fn excerpt(&self) -> String {
    self
      .snippet
      .iter()
      .flatten()
      .map(|segment| segment.text.as_str())
      .collect::<String>()
      .split_whitespace()
      .collect::<Vec<&str>>()
      .join(" ")
      .chars()
      .take(Self::LENGTH)
      .collect()
  }
}
