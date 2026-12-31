use super::*;

#[derive(Parser)]
pub(crate) struct Dictation {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true
  )]
  toggle: Toggle,
}

impl Dictation {
  const PROVIDER: &str = "speech";

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    match self.toggle {
      Toggle::Off => {
        installation.disconnect(Self::PROVIDER)?;
        installation.remove(Profile::Speech)?;
        installation.settings.turn(Profile::Speech, Toggle::Off);
        installation.save_settings()
      }
      Toggle::On => {
        println!("Getting dictation ready. The first time, this downloads about 800 MB.")?;

        installation
          .pull(Profile::Speech)
          .context(error::Download {
            name: "the speech server",
          })?;

        installation.settings.turn(Profile::Speech, Toggle::On);
        installation.save_settings()?;
        installation.start()?;
        installation.connect(Self::PROVIDER, &["http://speech:5092", "", ""])?;

        println!("What people dictate is now written down here")
      }
    }
  }
}
