use super::*;

#[derive(Parser)]
pub(crate) struct Searxng {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true
  )]
  toggle: Toggle,
}

impl Searxng {
  const PROVIDER: &str = "searxng";
  const SECRET: &str = "SEARXNG_SECRET";

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    match self.toggle {
      Toggle::Off => {
        installation.disconnect(Self::PROVIDER)?;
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
        installation.connect(Self::PROVIDER, &["http://searxng:8080"])
      }
    }
  }
}
