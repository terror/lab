use super::*;

#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct Connection {
  pub(crate) server: Option<Server>,
}

impl Connection {
  const FILENAME: &str = "server.json";

  pub(crate) fn load(dir: &Utf8Path, usual: Option<Server>) -> ConnectResult<Self> {
    let path = dir.join(Self::FILENAME);

    if let Some(json) = filesystem::read_to_string_opt(&path)? {
      return serde_json::from_str(&json).context(connect_error::Deserialize { path });
    }

    let used = filesystem::metadata_opt(dir)?.is_some();

    let connection = Self {
      server: usual.filter(|_| used),
    };

    connection.save(dir)?;

    Ok(connection)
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
      Connection::load(&root, None).unwrap_err().to_string(),
      format!("failed to deserialize server at `{path}`"),
    );
  }

  #[test]
  fn load_and_save() {
    let (_tempdir, root) = tempdir();

    let connection = Connection {
      server: Some("foo.example".parse().unwrap()),
    };

    connection.save(&root).unwrap();

    assert_eq!(Connection::load(&root, None).unwrap(), connection);
  }

  #[test]
  fn only_a_mac_that_used_lab_keeps_the_usual_server() {
    let (_tempdir, root) = tempdir();

    let usual = Some("foo.example".parse::<Server>().unwrap());

    let new = root.join("bar");

    for _ in 0..2 {
      assert_eq!(
        Connection::load(&new, usual.clone()).unwrap(),
        Connection { server: None },
      );
    }

    for usual in [usual.clone(), None] {
      assert_eq!(
        Connection::load(&root, usual).unwrap(),
        Connection {
          server: Some("foo.example".parse().unwrap()),
        },
      );
    }
  }
}
