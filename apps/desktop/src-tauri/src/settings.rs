use super::*;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct Settings {
  pub(crate) folder: Option<Utf8PathBuf>,
  pub(crate) id: Uuid,
  pub(crate) on: bool,
  #[serde(default)]
  pub(crate) trusted: bool,
}

impl Settings {
  const FILENAME: &str = "computer.json";

  pub(crate) fn load(dir: &Utf8Path) -> ComputerResult<Self> {
    let path = dir.join(Self::FILENAME);

    if let Some(json) = filesystem::read_to_string_opt(&path)? {
      return serde_json::from_str(&json).context(computer_error::DeserializeSettings { path });
    }

    let settings = Self {
      folder: None,
      id: Uuid::new_v4(),
      on: false,
      trusted: false,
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

  pub(crate) fn share(self, folder: Utf8PathBuf) -> Self {
    Self {
      trusted: self.trusted && self.folder.as_ref() == Some(&folder),
      folder: Some(folder),
      id: self.id,
      on: true,
    }
  }

  pub(crate) fn shared_folder(self) -> Option<Utf8PathBuf> {
    self.folder.filter(|_| self.on)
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
  fn existing_settings_ask_first() {
    let (_tempdir, root) = tempdir();

    let id = Uuid::new_v4();

    filesystem::write(
      &root.join(Settings::FILENAME),
      serde_json::json!({ "folder": "foo", "id": id, "on": true }).to_string(),
    )
    .unwrap();

    assert_eq!(
      Settings::load(&root).unwrap(),
      Settings {
        folder: Some("foo".into()),
        id,
        on: true,
        trusted: false,
      },
    );
  }

  #[test]
  fn folder_is_kept_while_off() {
    let (_tempdir, root) = tempdir();

    let dir = root.join("foo");

    let settings = Settings::load(&dir).unwrap();

    assert_eq!(Settings::load(&dir).unwrap(), settings);

    let off = Settings {
      folder: Some("bar".into()),
      ..settings
    };

    off.save(&dir).unwrap();

    assert_eq!(Settings::load(&dir).unwrap(), off);
    assert_eq!(off.clone().shared_folder(), None);

    assert_eq!(
      Settings { on: true, ..off }.shared_folder(),
      Some("bar".into()),
    );
  }

  #[test]
  fn trust_is_only_for_the_folder_it_was_given_to() {
    let settings = Settings {
      folder: Some("foo".into()),
      id: Uuid::new_v4(),
      on: false,
      trusted: true,
    };

    assert!(settings.clone().share("foo".into()).trusted);
    assert!(!settings.share("bar".into()).trusted);
  }
}
