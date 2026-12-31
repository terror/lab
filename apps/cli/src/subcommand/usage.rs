use super::*;

#[derive(Parser)]
pub(crate) struct UsageCommand {
  #[arg(
    default_value_t = 30,
    help = "Look back <COUNT> days",
    long,
    value_name = "COUNT"
  )]
  days: u32,
}

impl UsageCommand {
  pub(crate) fn run(self, installation: Installation) -> Result {
    let Usage { models, summary } =
      Api::open(&installation)?.get("usage", &[("days", &self.days.to_string())])?;

    let total = summary.filter(|_| !models.is_empty());

    println!(
      "{}",
      Table {
        empty: "Nothing used yet",
        headings: &["Model", "Answers", "Tokens in", "Tokens out", "Cost"],
        rows: models
          .into_iter()
          .chain(total)
          .map(UsageRow::cells)
          .collect(),
      },
    )
  }
}
