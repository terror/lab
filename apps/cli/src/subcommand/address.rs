use super::*;

#[derive(Parser)]
pub(crate) struct Address {
  #[arg(
    help = "Address to use, such as https://lab.example.com",
    value_name = "URL"
  )]
  origin: Option<Origin>,
}

impl Address {
  pub(crate) fn run(self, mut installation: Installation) -> Result {
    let Some(origin) = self.origin else {
      return println!("People open Lab at {}", installation.settings.origin()?);
    };

    installation.settings.set("LAB_ORIGIN", origin.as_ref());
    installation.save_settings()?;
    installation.start()
  }
}
