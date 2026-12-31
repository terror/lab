use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Origin(String);

impl Origin {
  const THIS_COMPUTER: [&str; 2] = ["127.0.0.1", "localhost"];

  pub(crate) fn is_local(&self) -> bool {
    let (_, host) = self.0.split_once("://").unwrap();

    Self::THIS_COMPUTER.contains(&name(host))
  }
}

impl AsRef<str> for Origin {
  fn as_ref(&self) -> &str {
    &self.0
  }
}

impl Display for Origin {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for Origin {
  type Err = OriginError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    let text = text.strip_suffix('/').unwrap_or(text);

    let (scheme, host) = text.split_once("://").ok_or(OriginError::Incomplete)?;

    let name = name(host);

    match scheme {
      "http" if !Self::THIS_COMPUTER.contains(&name) => return Err(OriginError::Insecure),
      "http" | "https" if !name.is_empty() => {}
      _ => return Err(OriginError::Incomplete),
    }

    if host.contains(|c: char| c == '/' || c.is_whitespace()) {
      return Err(OriginError::Path);
    }

    Ok(Self(text.into()))
  }
}

fn name(host: &str) -> &str {
  host.split_once(':').map_or(host, |(name, _port)| name)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(text: &str, expected: &str) {
      assert_eq!(text.parse::<Origin>().unwrap().as_ref(), expected);
    }

    case("http://127.0.0.1", "http://127.0.0.1");
    case("http://localhost:3000", "http://localhost:3000");
    case("https://foo.example/", "https://foo.example");
  }

  #[test]
  fn from_str_errors() {
    #[track_caller]
    fn case(text: &str, expected: OriginError) {
      assert_eq!(text.parse::<Origin>(), Err(expected));
    }

    case("", OriginError::Incomplete);
    case("foo.example", OriginError::Incomplete);
    case("ftp://foo.example", OriginError::Incomplete);
    case("https://", OriginError::Incomplete);
    case("http://foo.example", OriginError::Insecure);
    case("http://localhost.foo.example", OriginError::Insecure);
    case("http://localhost:3000/foo", OriginError::Path);
    case("https://foo.example/bar", OriginError::Path);
    case("https://foo bar", OriginError::Path);
  }

  #[test]
  fn is_local() {
    assert!(
      "http://localhost:3000"
        .parse::<Origin>()
        .unwrap()
        .is_local()
    );
    assert!(!"https://foo.example".parse::<Origin>().unwrap().is_local());
  }
}
