use super::*;

#[derive(Parser)]
pub(crate) struct Computer {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true,
    value_name = "off"
  )]
  toggle: Toggle,
}

impl Computer {
  const PROVIDER: &str = "LAB_SANDBOX_PROVIDER";

  pub(crate) fn run(self, mut installation: Installation) -> Result {
    match self.toggle {
      Toggle::Off => {
        installation.remove(Profile::Computer)?;
        installation.change(|settings| {
          settings.turn(Profile::Computer, Toggle::Off);
          settings.remove(Self::PROVIDER);
        })?;
        installation.start()?;

        println!("The computer is off. Its files are kept for next time.")
      }
      Toggle::On => {
        println!("Getting the computer ready. The first time, this downloads about 1 GB.")?;

        installation
          .pull(Profile::Computer)
          .context(error::Download {
            name: "the computer",
          })?;

        installation.change(|settings| {
          settings.turn(Profile::Computer, Toggle::On);
          settings.set(Self::PROVIDER, "local");
        })?;
        installation.start_with(Some(Profile::Computer))?;

        println!("Lab can now run code and work with files on its own computer here")
      }
    }
  }
}
