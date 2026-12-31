use super::*;

#[derive(Parser)]
pub(crate) struct Link {
  #[arg(help = "Their email, or yours if you leave it out")]
  email: Option<String>,
}

impl Link {
  pub(crate) fn run(self, lab: &Lab) -> Result {
    let link = match (lab, self.email) {
      (Lab::Here(installation), email)
        if email
          .as_deref()
          .is_none_or(|email| installation.settings.is_admin(email)) =>
      {
        ensure! {
          installation.healthy(),
          error::NotRunning,
        }

        PasswordLink::admin(installation)?
      }
      (_, None) => return error::Elsewhere.fail(),
      (_, Some(email)) => {
        let api = lab.api()?;

        ensure! {
          PasswordLink::available(&api)?,
          error::PasswordsOff,
        }

        PasswordLink::load(&api, &email, lab)?
      }
    };

    println!("Open this link to choose a password. It works for 7 days:\n{link}")
  }
}
