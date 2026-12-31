use super::*;

#[derive(Deserialize)]
pub(crate) struct UsageRow {
  cost: Dollars,
  input: u64,
  name: Option<String>,
  output: u64,
  responses: u64,
}

impl UsageRow {
  pub(crate) fn cells(self) -> Vec<String> {
    vec![
      self.name.unwrap_or_else(|| "Total".into()),
      Grouped(self.responses).to_string(),
      Grouped(self.input).to_string(),
      Grouped(self.output).to_string(),
      self.cost.to_string(),
    ]
  }
}
