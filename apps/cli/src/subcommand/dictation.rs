use super::*;

pub(crate) fn run(toggle: Toggle, mut installation: Installation) -> Result {
  match toggle {
    Toggle::Off => installation.disconnect(Profile::Speech),
    Toggle::On => {
      println!("Getting dictation ready. The first time, this downloads about 800 MB.")?;

      installation.add(Profile::Speech, "the speech server", |_settings| {})?;
      installation.connect(Profile::Speech, "http://speech:5092")?;

      println!("What people dictate is now written down here")
    }
  }
}
