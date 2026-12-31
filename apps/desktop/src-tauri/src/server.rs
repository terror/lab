use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Server(Url);

impl Server {
  const PROBE: &str = "api/sign-in";
  const THIS_MAC: [&str; 3] = ["127.0.0.1", "[::1]", "localhost"];
  const TIMEOUT: Duration = Duration::from_secs(15);

  pub(crate) fn find(&self) -> Result<Self, ServerError> {
    #[derive(Deserialize)]
    struct SignIn {
      #[serde(rename = "passwords")]
      _passwords: bool,
    }

    let unreachable = || ServerError::Unreachable {
      server: self.clone(),
    };

    let missing = || ServerError::Missing {
      server: self.clone(),
    };

    let mut response = Agent::config_builder()
      .http_status_as_error(false)
      .timeout_global(Some(Self::TIMEOUT))
      .tls_config(
        TlsConfig::builder()
          .root_certs(RootCerts::PlatformVerifier)
          .build(),
      )
      .build()
      .new_agent()
      .get(format!("{}{}", self.0, Self::PROBE))
      .call()
      .map_err(|_| unreachable())?;

    let found = response
      .get_uri()
      .to_string()
      .parse::<Self>()
      .map_err(|_| missing())?;

    let body = response
      .body_mut()
      .read_to_string()
      .map_err(|_| unreachable())?;

    serde_json::from_str::<SignIn>(&body).map_err(|_| missing())?;

    Ok(found)
  }
}

impl Display for Server {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0.origin().ascii_serialization(), f)
  }
}

impl From<Server> for Url {
  fn from(server: Server) -> Self {
    server.0
  }
}

impl FromStr for Server {
  type Err = ServerError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    let text = text.trim();

    let url = if text.contains("://") {
      text.parse::<Url>()
    } else if Self::THIS_MAC
      .iter()
      .any(|name| text.split(['/', ':']).next() == Some(name))
    {
      format!("http://{text}").parse::<Url>()
    } else {
      format!("https://{text}").parse::<Url>()
    }
    .map_err(|_| ServerError::Incomplete)?;

    let host = url.host_str().ok_or(ServerError::Incomplete)?;

    match url.scheme() {
      "http" if !Self::THIS_MAC.contains(&host) => return Err(ServerError::Insecure),
      "http" | "https" => {}
      _ => return Err(ServerError::Incomplete),
    }

    url
      .origin()
      .ascii_serialization()
      .parse::<Url>()
      .map(Self)
      .map_err(|_| ServerError::Incomplete)
  }
}

#[cfg(test)]
mod tests {
  use {super::*, std::io::Write, std::net::TcpListener};

  fn answering(body: &'static str) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();

    let server = listener.local_addr().unwrap().to_string();

    thread::spawn(move || {
      let (mut stream, _) = listener.accept().unwrap();

      let _ = stream.read(&mut [0; 1024]).unwrap();

      write!(
        stream,
        "HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}",
        body.len(),
      )
      .unwrap();
    });

    server.parse::<Server>().unwrap()
  }

  #[test]
  fn find() {
    let lab = answering(r#"{ "passwords": true }"#);

    assert_eq!(lab.find(), Ok(lab));

    let other = answering("foo");

    assert_eq!(
      other.find(),
      Err(ServerError::Missing {
        server: other.clone()
      })
    );

    assert_eq!(
      other.find(),
      Err(ServerError::Unreachable {
        server: other.clone()
      })
    );
  }

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(text: &str, expected: &str) {
      assert_eq!(text.parse::<Server>().unwrap().to_string(), expected);
    }

    case(" foo.example ", "https://foo.example");
    case("foo.example:8443/bar", "https://foo.example:8443");
    case("https://Foo.example/c/1?bar#baz", "https://foo.example");
    case("https://bar@foo.example", "https://foo.example");
    case("localhost:3000", "http://localhost:3000");
    case("127.0.0.1", "http://127.0.0.1");
    case("http://[::1]:3000", "http://[::1]:3000");
  }

  #[test]
  fn from_str_errors() {
    #[track_caller]
    fn case(text: &str, expected: ServerError) {
      assert_eq!(text.parse::<Server>(), Err(expected));
    }

    case("", ServerError::Incomplete);
    case("foo bar", ServerError::Incomplete);
    case("ftp://foo.example", ServerError::Incomplete);
    case(connect::page().as_str(), ServerError::Incomplete);
    case("http://foo.example", ServerError::Insecure);
    case("http://localhost.foo.example", ServerError::Insecure);
  }
}
