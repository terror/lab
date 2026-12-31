use super::*;

pub(crate) enum Lab {
  Elsewhere(Account),
  Here(Installation),
}

impl Lab {
  pub(crate) fn api(&self) -> Result<Api> {
    match self {
      Self::Elsewhere(account) => Ok(Api::elsewhere(account)),
      Self::Here(installation) => Api::open(installation),
    }
  }

  pub(crate) fn chat_address(&self, chat: Id) -> Result<String> {
    Ok(format!("{}/c/{chat}", self.origin()?))
  }

  pub(crate) fn find() -> Result<Self> {
    if Installation::exists() {
      return Ok(Self::Here(Installation::load()?));
    }

    Account::load()?
      .map(Self::Elsewhere)
      .context(error::AccountMissing)
  }

  pub(crate) fn server(&self) -> String {
    match self {
      Self::Elsewhere(account) => account.origin.to_string(),
      Self::Here(installation) => installation.server(),
    }
  }

  pub(crate) fn origin(&self) -> Result<&str> {
    match self {
      Self::Elsewhere(account) => Ok(account.origin.as_ref()),
      Self::Here(installation) => installation.settings.origin(),
    }
  }
}
