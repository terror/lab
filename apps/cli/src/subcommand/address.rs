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
  pub(crate) fn run(self) -> Result {
    let Some(origin) = self.origin else {
      return println!(
        "People open Lab at {}",
        Installation::load()?.settings.origin()?
      );
    };

    let mut installation = Installation::lock_settled()?;

    installation.change(|settings| settings.set("LAB_ORIGIN", origin.as_ref()))?;
    installation.start()
  }
}
