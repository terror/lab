use super::*;

#[derive(Deserialize, Serialize)]
pub(crate) struct Account {
  pub(crate) cookie: String,
  pub(crate) origin: Origin,
}

impl Account {
  pub(crate) fn email(&self) -> Result<String> {
    #[derive(Deserialize)]
    struct Current {
      user: User,
    }

    #[derive(Deserialize)]
    struct User {
      email: String,
    }

    let current = Api::elsewhere(self).get::<Option<Current>>("auth/get-session", &[])?;

    Ok(current.context(error::SignedOut)?.user.email)
  }

  pub(crate) fn forget() -> Result {
    Ok(filesystem::remove_file_opt(&Self::path()?)?)
  }

  pub(crate) fn load() -> Result<Option<Self>> {
    let path = Self::path()?;

    let Some(json) = filesystem::read_to_string_opt(&path)? else {
      return Ok(None);
    };

    serde_json::from_str(&json).context(error::AccountRead { path })
  }

  fn path() -> Result<Utf8PathBuf> {
    let directory = env::var("XDG_CONFIG_HOME")
      .map(Utf8PathBuf::from)
      .or_else(|_| env::var("HOME").map(|home| Utf8Path::new(&home).join(".config")))
      .ok()
      .context(error::Home)?;

    Ok(directory.join("lab/account.json"))
  }

  pub(crate) fn save(&self) -> Result {
    let path = Self::path()?;

    if let Some(directory) = path.parent() {
      filesystem::create_dir_all(directory)?;
    }

    Ok(filesystem::write_private(&path, &json!(self).to_string())?)
  }
}
