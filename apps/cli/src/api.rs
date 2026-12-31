use super::*;

pub(crate) struct Api {
  agent: Agent,
  base: String,
  session: Session,
}

impl Api {
  pub(crate) fn accept(origin: &Origin, code: &str, pair: &Pair) -> Result<String> {
    let response = succeed(
      secure_agent()
        .post(format!("{origin}/api/auth/handoff/accept"))
        .content_type("application/json")
        .send(json!({ "token": code, "verifier": pair.verifier() }).to_string()),
    )?;

    response
      .headers()
      .get_all("set-cookie")
      .iter()
      .filter_map(|cookie| cookie.to_str().ok()?.split(';').next())
      .find(|cookie| {
        cookie
          .split_once('=')
          .is_some_and(|(name, _value)| name.ends_with("session_token"))
      })
      .map(Into::into)
      .context(error::LabMissing {
        origin: origin.clone(),
      })
  }

  pub(crate) fn answer(&self, chat: Id, after: u64) -> Result<AnswerEvents<BodyReader<'static>>> {
    let body = read(
      self
        .request(
          self
            .agent
            .get(self.url(&format!("conversations/{chat}/answer"))),
        )
        .query("after", after.to_string())
        .call(),
    )?;

    Ok(AnswerEvents::new(body.into_reader()))
  }

  pub(crate) fn call(
    &self,
    method: &str,
    path: &str,
    query: &[(&str, &str)],
    body: &Map<String, Value>,
    json: bool,
  ) -> Result<String> {
    let accept = if json { "application/json" } else { "text/plain" };

    let url = self.url(path);

    let request = |builder: RequestBuilder<ureq::typestate::WithoutBody>| {
      self
        .request(builder)
        .header("accept", accept)
        .query_pairs(query.iter().copied())
        .call()
    };

    let response = match method {
      "DELETE" => request(self.agent.delete(url)),
      "GET" => request(self.agent.get(url)),
      _ => {
        let builder = match method {
          "PATCH" => self.agent.patch(url),
          "PUT" => self.agent.put(url),
          _ => self.agent.post(url),
        };

        self
          .request(builder)
          .header("accept", accept)
          .content_type("application/json")
          .send(json!(body).to_string())
      }
    };

    read(response)?.read_to_string().context(error::Request)
  }

  pub(crate) fn delete(&self, path: &str) -> Result {
    read(self.request(self.agent.delete(self.url(path))).call())?;

    Ok(())
  }

  pub(crate) fn elsewhere(account: &Account) -> Self {
    Self {
      agent: secure_agent(),
      base: account.origin.to_string(),
      session: Session::saved(&account.cookie),
    }
  }

  pub(crate) fn find(origin: &Origin) -> Result {
    #[derive(Deserialize)]
    struct SignIn {
      #[serde(rename = "passwords")]
      _passwords: bool,
    }

    let response = secure_agent()
      .get(format!("{origin}/api/sign-in"))
      .call()
      .context(error::Request)?;

    json::<SignIn>(response.into_body())
      .ok()
      .context(error::LabMissing {
        origin: origin.clone(),
      })?;

    Ok(())
  }

  pub(crate) fn get<T: DeserializeOwned>(&self, path: &str, query: &[(&str, &str)]) -> Result<T> {
    json(read(
      self
        .request(self.agent.get(self.url(path)))
        .query_pairs(query.iter().copied())
        .call(),
    )?)
  }

  pub(crate) fn open(installation: &Installation) -> Result<Self> {
    ensure! {
      installation.healthy(),
      error::NotRunning,
    }

    Ok(Self {
      agent: agent(),
      base: installation.server(),
      session: Session::open(installation)?,
    })
  }

  pub(crate) fn patch<T: DeserializeOwned>(&self, path: &str, body: &Value) -> Result<T> {
    json(self.send(self.agent.patch(self.url(path)), body)?)
  }

  pub(crate) fn post<T: DeserializeOwned>(&self, path: &str, body: &Value) -> Result<T> {
    json(self.send(self.agent.post(self.url(path)), body)?)
  }

  pub(crate) fn put(&self, path: &str, body: &Value) -> Result {
    self.send(self.agent.put(self.url(path)), body)?;

    Ok(())
  }

  fn request<B>(&self, request: RequestBuilder<B>) -> RequestBuilder<B> {
    request.header("cookie", &self.session.cookie)
  }

  fn send(&self, request: RequestBuilder<WithBody>, body: &Value) -> Result<Body> {
    read(
      self
        .request(request)
        .content_type("application/json")
        .send(body.to_string()),
    )
  }

  pub(crate) fn sign_out(&self) -> Result {
    self.send(
      self
        .agent
        .post(self.url("auth/sign-out"))
        .header("origin", &self.base),
      &json!({}),
    )?;

    Ok(())
  }

  fn url(&self, path: &str) -> String {
    format!("{}/api/{path}", self.base)
  }
}

pub(crate) fn agent() -> Agent {
  Agent::config_builder()
    .http_status_as_error(false)
    .proxy(None)
    .build()
    .into()
}

fn json<T: DeserializeOwned>(body: Body) -> Result<T> {
  serde_json::from_reader(body.into_reader()).context(error::Response)
}

fn read(response: Result<Response<Body>, ureq::Error>) -> Result<Body> {
  Ok(succeed(response)?.into_body())
}

fn secure_agent() -> Agent {
  Agent::config_builder()
    .http_status_as_error(false)
    .max_redirects(0)
    .max_redirects_will_error(false)
    .tls_config(
      TlsConfig::builder()
        .root_certs(RootCerts::PlatformVerifier)
        .build(),
    )
    .build()
    .into()
}

fn succeed(response: Result<Response<Body>, ureq::Error>) -> Result<Response<Body>> {
  #[derive(Deserialize)]
  struct Problem {
    #[serde(alias = "message")]
    error: String,
  }

  let response = response.context(error::Request)?;

  if response.status().is_success() {
    return Ok(response);
  }

  ensure! {
    response.status() != StatusCode::UNAUTHORIZED,
    error::SignedOut,
  }

  let message = json::<Problem>(response.into_body()).map_or_else(
    |_| "Couldn’t finish that. Try again.".into(),
    |problem| problem.error,
  );

  error::Server { message }.fail()
}
