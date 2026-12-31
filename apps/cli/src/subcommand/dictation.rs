use super::*;

#[derive(Parser)]
pub(crate) struct Dictation {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true,
    value_name = "off"
  )]
  toggle: Toggle,
}

impl Dictation {
  const PROVIDER: &str = "speech";

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    match self.toggle {
      Toggle::Off => {
        let api = Api::open(&installation)?;

        Provider::find(&api, Self::PROVIDER)?.disconnect(&api)?;
        installation.remove(Profile::Speech)?;
        installation.change(|settings| settings.turn(Profile::Speech, Toggle::Off))
      }
      Toggle::On => {
        println!("Getting dictation ready. The first time, this downloads about 800 MB.")?;

        installation
          .pull(Profile::Speech)
          .context(error::Download {
            name: "the speech server",
          })?;

        installation.change(|settings| settings.turn(Profile::Speech, Toggle::On))?;
        installation.start_with(Some(Profile::Speech))?;

        let api = Api::open(&installation)?;

        Provider::find(&api, Self::PROVIDER)?.connect(
          &api,
          BTreeMap::from([("address", "http://speech:5092".into())]),
        )?;

        println!("What people dictate is now written down here")
      }
    }
  }
}
