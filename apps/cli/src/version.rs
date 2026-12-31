use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Version(String);

impl Version {
  const LATEST: &str = "https://github.com/terror/lab/releases/latest";

  pub(crate) fn latest() -> Result<Self> {
    let address = Command::new("curl")
      .args(["--fail", "--silent", "--show-error", "--location", "--head"])
      .args(["--output", "/dev/null", "--write-out", "%{url_effective}"])
      .arg(Self::LATEST)
      .read()
      .context(error::VersionLatest)?;

    let (_, version) = address
      .rsplit_once("/tag/")
      .context(error::VersionAddress { address: &address })?;

    Ok(version.parse()?)
  }
}

impl AsRef<str> for Version {
  fn as_ref(&self) -> &str {
    &self.0
  }
}

impl Display for Version {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for Version {
  type Err = VersionError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    ensure! {
      text.starts_with(|c: char| c.is_ascii_alphanumeric())
        && text
          .chars()
          .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_')),
      version_error::Version { text },
    }

    Ok(Self(text.into()))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(text: &str) {
      assert_eq!(text.parse::<Version>().unwrap().to_string(), text);
    }

    case("0.11.0");
    case("latest");
  }

  #[test]
  fn from_str_errors() {
    #[track_caller]
    fn case(text: &str) {
      assert_eq!(
        text.parse::<Version>(),
        Err(VersionError { text: text.into() })
      );
    }

    case("");
    case("-foo");
    case("../foo");
    case("foo bar");
  }
}
