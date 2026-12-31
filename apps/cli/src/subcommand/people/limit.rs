use super::*;

#[derive(Parser)]
pub(crate) struct Limit {
  #[arg(help = "Dollars they can spend a month", index = 2)]
  amount: Dollars,
  #[arg(help = "Their email, from `./lab people`", index = 1)]
  email: String,
}

impl Limit {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let Self { amount, email } = self;

    People::change(
      &api,
      &People::load(&api)?.person(&email)?.id,
      &json!({ "limit": amount }),
    )?;

    println!("{email} can spend {amount} a month")
  }
}
