use super::*;

const PROVIDER: &str = "LAB_SANDBOX_PROVIDER";

pub(crate) fn run(toggle: Toggle, mut installation: Installation) -> Result {
  match toggle {
    Toggle::Off => {
      installation.remove(Profile::Computer)?;
      installation.change(|settings| {
        settings.turn(Profile::Computer, Toggle::Off);
        settings.remove(PROVIDER);
      })?;
      installation.start()?;

      println!("The computer is off. Its files are kept for next time.")
    }
    Toggle::On => {
      println!("Getting the computer ready. The first time, this downloads about 1 GB.")?;

      installation.add(Profile::Computer, "the computer", |settings| {
        settings.set(PROVIDER, "local");
      })?;

      println!("Lab can now run code and work with files on its own computer here")
    }
  }
}
