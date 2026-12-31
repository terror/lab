use super::*;

fn default_model(catalog: Catalog) -> String {
  catalog
    .default
    .map_or_else(|| "None".into(), |model| model.to_string())
}

fn elsewhere(account: &Account) -> Result<Vec<(&'static str, String)>> {
  let catalog = Api::elsewhere(account).get::<Catalog>("models", &[])?;

  Ok(vec![
    ("Address", account.origin.to_string()),
    ("Signed in as", account.email()?),
    ("Default model", default_model(catalog)),
  ])
}

fn here(installation: &Installation) -> Result<Vec<(&'static str, String)>> {
  let api = Api::open(installation)?;

  let catalog = api.get::<Catalog>("models", &[])?;

  let people = People::load(&api)?.members;

  let spent = people
    .iter()
    .map(|person| person.spent)
    .fold(Dollars::default(), Add::add);

  Ok(vec![
    ("Version", installation.settings.version()?.to_string()),
    ("Address", installation.settings.origin()?.into()),
    ("Default model", default_model(catalog)),
    ("People", people.len().to_string()),
    ("Spent this month", spent.to_string()),
    (
      "Last backup",
      installation
        .backups()?
        .pop()
        .map_or_else(|| "None".into(), |backup| backup.time().to_string()),
    ),
  ])
}

pub(crate) fn run(lab: Lab) -> Result {
  let rows = match lab {
    Lab::Elsewhere(account) => elsewhere(&account)?,
    Lab::Here(installation) => here(&installation)?,
  };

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
