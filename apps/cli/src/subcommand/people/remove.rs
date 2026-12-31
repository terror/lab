use super::*;

#[derive(Parser)]
pub(crate) struct Remove {
  #[arg(help = "Their email, from `./lab people`")]
  email: String,
}

impl Remove {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let Self { email } = self;

    let people = People::load(&api)?;

    if let Some(invite) = people.invite(&email) {
      api.delete(&format!("people/invites/{}", invite.id))?;

      return println!("Canceled the invite for {email}");
    }

    let people = People::change(
      &api,
      &people.person(&email)?.id,
      &json!({ "removed": true }),
    )?;

    println!(
      "Removed {email}. Their chats are deleted on {}.",
      people.removed(&email)?.deleted_on(),
    )
  }
}
