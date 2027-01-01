use super::*;

#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct Connection {
  pub(crate) server: Option<Server>,
}

impl Connection {
  const FILENAME: &str = "server.json";

  pub(crate) fn load(dir: &Utf8Path) -> ConnectResult<Self> {
    let path = dir.join(Self::FILENAME);

    let Some(json) = filesystem::read_to_string_opt(&path)? else {
      return Ok(Self { server: None });
    };

    serde_json::from_str(&json).context(connect_error::Deserialize { path })
  }

  pub(crate) fn save(&self, dir: &Utf8Path) -> FilesystemResult {
    filesystem::replace(
      &dir.join(Self::FILENAME),
      serde_json::json!(self).to_string(),
    )
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn deserialize_error() {
    let (_tempdir, root) = tempdir();

    let path = root.join(Connection::FILENAME);

    filesystem::write(&path, "foo").unwrap();

    assert_eq!(
      Connection::load(&root).unwrap_err().to_string(),
      format!("failed to deserialize server at `{path}`"),
    );
  }

  #[test]
  fn load_and_save() {
    let (_tempdir, root) = tempdir();

    for server in [None, Some("foo.example".parse().unwrap())] {
      let connection = Connection { server };

      connection.save(&root).unwrap();

      assert_eq!(Connection::load(&root).unwrap(), connection);
    }
  }

  #[test]
  fn load_without_a_file() {
    let (_tempdir, root) = tempdir();

    assert_eq!(
      Connection::load(&root).unwrap(),
      Connection { server: None },
    );
  }
}
