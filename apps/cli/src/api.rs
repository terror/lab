use super::*;

pub(crate) struct Api {
  agent: Agent,
  base: String,
  session: Session,
}

impl Api {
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

  pub(crate) fn delete(&self, path: &str) -> Result {
    read(self.request(self.agent.delete(self.url(path))).call())?;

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
  #[derive(Deserialize)]
  struct Problem {
    error: String,
  }

  let response = response.context(error::Request)?;

  if response.status().is_success() {
    return Ok(response.into_body());
  }

  let message = json::<Problem>(response.into_body()).map_or_else(
    |_| "Couldn’t finish that. Try again.".into(),
    |problem| problem.error,
  );

  error::Server { message }.fail()
}
