use super::*;

#[derive(Parser)]
pub(crate) struct Connect {
  #[arg(help = "Name of the provider, from `./lab providers --all`")]
  provider: String,
}

impl Connect {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let provider = Provider::find(&api, &self.provider)?;

    let mut settings = BTreeMap::new();

    for field in &provider.fields {
      if let Some(answer) = field.ask()? {
        settings.insert(field.id.as_str(), answer);
      }
    }

    provider.connect(&api, settings)
  }
}
