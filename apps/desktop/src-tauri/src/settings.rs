use super::*;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct Settings {
  pub(crate) folder: Option<Utf8PathBuf>,
  pub(crate) id: Uuid,
  pub(crate) on: bool,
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
}
