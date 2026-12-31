use super::*;

#[derive(Parser)]
pub(crate) struct Restore {
  #[arg(help = "Their email, from `./lab people`")]
  email: String,
}

impl Restore {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let Self { email } = self;

    let people = People::load(&api)?;

    let id = people
      .person(&email)
      .map(|person| &person.id)
      .or_else(|_| people.removed(&email).map(|person| &person.id))?;

    People::change(&api, id, &json!({ "removed": false, "suspended": false }))?;

    println!("{email} can use Lab again")
  }
}
