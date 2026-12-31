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
        installation.settings.turn(Profile::Searxng, Toggle::Off);
        installation.save_settings()
      }
      Toggle::On => {
        installation.settings.turn(Profile::Searxng, Toggle::On);

        if installation.settings.get(Self::SECRET).is_none() {
          installation.settings.set(Self::SECRET, &secret()?);
        }

        installation.save_settings()?;

        installation
          .compose()
          .args(["pull", "--quiet", Profile::Searxng.name()])
          .guard()
          .context(error::Download { name: "SearXNG" })?;

        installation.start()?;

        let api = Api::open(&installation)?;

        Provider::find(&api, Self::PROVIDER)?.connect(
          &api,
          BTreeMap::from([("address", "http://searxng:8080".into())]),
        )
      }
    }
  }
}
