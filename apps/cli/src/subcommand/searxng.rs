use super::*;

#[derive(Parser)]
pub(crate) struct Searxng {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true,
    value_name = "off"
  )]
  toggle: Toggle,
}

impl Searxng {
  const PROVIDER: &str = "searxng";
  const SECRET: &str = "SEARXNG_SECRET";

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    match self.toggle {
      Toggle::Off => {
        let api = Api::open(&installation)?;

        Provider::find(&api, Self::PROVIDER)?.disconnect(&api)?;
        installation.remove(Profile::Searxng)?;
        installation.change(|settings| settings.turn(Profile::Searxng, Toggle::Off))
      }
      Toggle::On => {
        installation
          .pull(Profile::Searxng)
          .context(error::Download { name: "SearXNG" })?;

        let secret = secret()?;

        installation.change(|settings| {
          settings.turn(Profile::Searxng, Toggle::On);

          if settings.get(Self::SECRET).is_none() {
            settings.set(Self::SECRET, &secret);
          }
        })?;

        installation.start_with(Some(Profile::Searxng))?;

        let api = Api::open(&installation)?;

        Provider::find(&api, Self::PROVIDER)?.connect(
          &api,
          BTreeMap::from([("address", "http://searxng:8080".into())]),
        )
      }
    }
  }
}
