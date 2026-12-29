use super::*;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(from = "StoredSettings", into = "StoredSettings")]
pub(crate) struct Settings {
  pub(crate) id: Uuid,
  pub(crate) sharing: Sharing,
}

impl Settings {
  const FILENAME: &str = "computer.json";

  pub(crate) fn load(dir: &Utf8Path) -> ComputerResult<Self> {
    let path = dir.join(Self::FILENAME);

    if let Some(json) = filesystem::read_to_string_opt(&path)? {
      return serde_json::from_str(&json).context(computer_error::DeserializeSettings { path });
    }

    let settings = Self {
      id: Uuid::new_v4(),
      sharing: Sharing::Never,
    };

    settings.save(dir)?;

    Ok(settings)
  }

  pub(crate) fn save(&self, dir: &Utf8Path) -> ComputerResult {
    filesystem::create_dir_all(dir)?;

    filesystem::write(
      &dir.join(Self::FILENAME),
      serde_json::json!(self).to_string(),
    )?;

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn deserialize_error() {
    let (_tempdir, root) = tempdir();

    let path = root.join(Settings::FILENAME);

    filesystem::write(&path, "foo").unwrap();

    assert_eq!(
      Settings::load(&root).unwrap_err().to_string(),
      format!("failed to deserialize settings at `{path}`"),
    );
  }

  #[test]
  fn load_creates_settings() {
    let (_tempdir, root) = tempdir();

    let dir = root.join("foo");

    let settings = Settings::load(&dir).unwrap();

    assert_eq!(settings.sharing, Sharing::Never);
    assert_eq!(Settings::load(&dir).unwrap(), settings);
  }

  #[test]
  fn load_existing_settings() {
    #[track_caller]
    fn case(json: serde_json::Value, sharing: Sharing) {
      let (_tempdir, root) = tempdir();

      filesystem::write(&root.join(Settings::FILENAME), json.to_string()).unwrap();

      let settings = Settings::load(&root).unwrap();

      assert_eq!(
        settings,
        Settings {
          id: Uuid::nil(),
          sharing,
        },
      );

      settings.save(&root).unwrap();

      assert_eq!(Settings::load(&root).unwrap(), settings);
    }

    let id = Uuid::nil();

    case(
      serde_json::json!({ "folder": null, "id": id, "on": false }),
      Sharing::Never,
    );

    case(
      serde_json::json!({ "folder": "foo", "id": id, "on": false, "trusted": false }),
      Sharing::Off {
        folder: "foo".into(),
      },
    );

    case(
      serde_json::json!({ "folder": "foo", "id": id, "on": true }),
      Sharing::On {
        folder: "foo".into(),
        trusted: false,
      },
    );

    case(
      serde_json::json!({ "folder": "foo", "id": id, "on": true, "trusted": true }),
      Sharing::On {
        folder: "foo".into(),
        trusted: true,
      },
    );
  }
}
