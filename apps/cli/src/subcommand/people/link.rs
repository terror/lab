use super::*;

#[derive(Parser)]
pub(crate) struct Link {
  #[arg(help = "Their email, or yours if you leave it out")]
  email: Option<String>,
}

impl Link {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let others = self
      .email
      .filter(|email| !installation.settings.is_admin(email));

    let link = if let Some(email) = others {
      let api = Api::open(installation)?;

      ensure! {
        PasswordLink::available(&api)?,
        error::PasswordsOff,
      }

      PasswordLink::load(&api, &email, installation)?
    } else {
      ensure! {
        installation.healthy(),
        error::NotRunning,
      }

      PasswordLink::admin(installation)?
    };

    println!("Open this link to choose a password. It works for 7 days:\n{link}")
  }
}
