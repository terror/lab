use super::*;

#[derive(Parser)]
pub(crate) struct SignIn {
  #[arg(help = "Address you open Lab at, the last one if you leave it out")]
  address: Option<Origin>,
}

impl SignIn {
  pub(crate) fn run(self) -> Result {
    ensure! {
      !Installation::exists(),
      error::SignInHere,
    }

    let previous = Account::load().ok().flatten();

    let origin = self
      .address
      .or_else(|| previous.as_ref().map(|account| account.origin.clone()))
      .context(error::AccountMissing)?;

    Api::find(&origin)?;

    let pair = Pair::new()?;

    println!(
      "Open this link in your browser, then paste the code it shows you:\n{origin}/terminal?challenge={}\n",
      pair.challenge(),
    )?;

    print!("Code: ")?;

    let mut code = String::new();

    io::stdin().read_line(&mut code).context(error::Stdin)?;

    let account = Account {
      cookie: Api::accept(&origin, code.trim(), &pair)?,
      origin,
    };

    let email = account.email()?;

    account.save()?;

    if let Some(previous) = previous {
      Api::elsewhere(&previous).sign_out().ok();
    }

    println!("Signed in to {} as {email}", account.origin)
  }
}
