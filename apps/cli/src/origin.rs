use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Origin(String);

impl Origin {
  const THIS_COMPUTER: [&str; 3] = ["127.0.0.1", "[::1]", "localhost"];

  pub(crate) fn is_local(&self) -> bool {
    self.0.parse::<Uri>().is_ok_and(|uri| {
      uri
        .host()
        .is_some_and(|host| Self::THIS_COMPUTER.contains(&host))
    })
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
    let (scheme, rest) = text.split_once("://").ok_or(OriginError::Incomplete)?;

    let host = rest.strip_suffix('/').unwrap_or(rest);

    if host.is_empty() || host.starts_with(':') {
      return Err(OriginError::Incomplete);
    }

    let authority = host
      .parse::<Authority>()
      .ok()
      .filter(|authority| !authority.as_str().contains('@'))
      .ok_or(OriginError::Path)?;

    match scheme {
      "http" if !Self::THIS_COMPUTER.contains(&authority.host()) => {
        return Err(OriginError::Insecure);
      }
      "http" | "https" => {}
      _ => return Err(OriginError::Incomplete),
    }

    Ok(Self(format!("{scheme}://{authority}")))
  }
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
    case("http://[::1]:3000", "http://[::1]:3000");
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
    case("https://:443", OriginError::Incomplete);
    case("http://foo.example", OriginError::Insecure);
    case("http://localhost.foo.example", OriginError::Insecure);
    case("http://localhost:3000/foo", OriginError::Path);
    case("https://foo.example/bar", OriginError::Path);
    case("https://foo.example?bar", OriginError::Path);
    case("https://foo.example#bar", OriginError::Path);
    case("https://bar@foo.example", OriginError::Path);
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
