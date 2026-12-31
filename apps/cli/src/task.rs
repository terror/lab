use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Task {
  pub(crate) description: String,
  pub(crate) id: Id,
  pub(crate) next_run_at: Option<Timestamp>,
  pub(crate) timezone: String,
  pub(crate) title: String,
}

impl Task {
  pub(crate) fn next(&self) -> String {
    let Some(next) = self.next_run_at else {
      return "Paused".into();
    };

    let timezone = TimeZone::get(&self.timezone).unwrap_or(TimeZone::UTC);

    Time(next.to_zoned_datetime(timezone)).to_string()
  }
}
