use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Version(String);

impl Version {
  const LATEST: &str = "https://github.com/terror/lab/releases/latest";

  pub(crate) fn is_older_than(&self, other: &Self) -> bool {
    self
      .numbers()
      .zip(other.numbers())
      .is_some_and(|(this, other)| this < other)
  }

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

  fn numbers(&self) -> Option<Vec<u64>> {
    self.0.split('.').map(|part| part.parse().ok()).collect()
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

  #[test]
  fn is_older_than() {
    #[track_caller]
    fn case(this: &str, other: &str, expected: bool) {
      assert_eq!(
        this
          .parse::<Version>()
          .unwrap()
          .is_older_than(&other.parse().unwrap()),
        expected,
      );
    }

    case("0.9.0", "0.10.0", true);
    case("0.10.0", "0.10.0", false);
    case("0.10.1", "0.10.0", false);
    case("foo", "0.10.0", false);
  }
}
