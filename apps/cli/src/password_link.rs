use super::*;

pub(crate) struct PasswordLink {
  link: String,
  local: bool,
}

impl PasswordLink {
  pub(crate) fn admin(installation: &Installation) -> Result<Self> {
    Ok(Self {
      link: installation.admin_link()?,
      local: false,
    })
  }

  pub(crate) fn available(api: &Api) -> Result<bool> {
    #[derive(Deserialize)]
    struct SignIn {
      passwords: bool,
    }

    Ok(api.get::<SignIn>("sign-in", &[])?.passwords)
  }

  pub(crate) fn load(api: &Api, email: &str, installation: &Installation) -> Result<Self> {
    #[derive(Deserialize)]
    struct Created {
      link: String,
    }

    let Created { link } = api.post("people/links", &json!({ "email": email }))?;

    Ok(Self {
      link,
      local: installation
        .settings
        .origin()?
        .parse::<Origin>()
        .is_ok_and(|origin| origin.is_local()),
    })
  }
}

impl Display for PasswordLink {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let Self { link, local } = self;

    write!(f, "{link}")?;

    if *local {
      write!(
        f,
        "\n\nThis link opens only on the computer Lab runs on. To let others in, give Lab an address first, then make a new link: https://github.com/terror/lab/blob/master/docs/running/address.md",
      )?;
    }

    Ok(())
  }
}
