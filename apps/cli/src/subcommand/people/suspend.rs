use super::*;

#[derive(Parser)]
pub(crate) struct Suspend {
  #[arg(help = "Their email, from `./lab people`")]
  email: String,
}

impl Suspend {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let Self { email } = self;

    People::change(
      &api,
      &People::load(&api)?.person(&email)?.id,
      &json!({ "suspended": true }),
    )?;

    println!("Suspended {email}")
  }
}
