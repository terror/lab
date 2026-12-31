use super::*;

pub(crate) fn run() -> Result {
  let account = Account::load()?.context(error::AccountMissing)?;

  let ended = Api::elsewhere(&account).sign_out();

  Account::forget()?;

  ended.context(error::SignOut)?;

  println!("Signed out of {}", account.origin)
}
