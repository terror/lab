use super::*;

#[derive(Parser)]
pub(crate) struct InvitePerson {
  #[arg(help = "Their email")]
  email: String,
}

impl InvitePerson {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let Self { email } = self;

    api.post::<IgnoredAny>("people/invites", &json!({ "email": email }))?;

    if !PasswordLink::available(&api)? {
      return println!("Invited {email}. They can now sign in with Google.");
    }

    let link = PasswordLink::load(&api, &email, installation)?;

    println!("Invited {email}. Send them this link, which works for 7 days:\n{link}")
  }
}
