use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  let api = Api::open(&installation)?;

  let catalog = api.get::<Catalog>("models", &[])?;

  let people = People::load(&api)?.members;

  let spent = people
    .iter()
    .map(|person| person.spent)
    .fold(Dollars::default(), Add::add);

  let rows = [
    ("Version", installation.settings.version()?.to_string()),
    ("Address", installation.settings.origin()?.into()),
    (
      "Default model",
      catalog
        .default
        .map_or_else(|| "None".into(), |model| model.to_string()),
    ),
    ("People", people.len().to_string()),
    ("Spent this month", spent.to_string()),
    (
      "Last backup",
      installation
        .backups()?
        .pop()
        .map_or_else(|| "None".into(), |backup| backup.time().to_string()),
    ),
  ];

  println!(
    "{}",
    Table {
      empty: "",
      headings: &[],
      rows: rows
        .into_iter()
        .map(|(name, value)| vec![name.into(), value])
        .collect(),
    },
  )
}
