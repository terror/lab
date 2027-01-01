use super::*;

#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct AskSettings {
  pub(crate) shortcut: Option<AskShortcut>,
}

impl AskSettings {
  const FILENAME: &str = "ask.json";

  pub(crate) fn load(dir: &Utf8Path) -> AskResult<Self> {
    let path = dir.join(Self::FILENAME);

    let Some(json) = filesystem::read_to_string_opt(&path)? else {
      return Ok(Self {
        shortcut: Some(AskShortcut::default()),
      });
    };

    serde_json::from_str(&json).context(ask_error::Deserialize { path })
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

    let path = root.join(AskSettings::FILENAME);

    filesystem::write(&path, "foo").unwrap();

    assert_eq!(
      AskSettings::load(&root).unwrap_err().to_string(),
      format!("failed to deserialize the ask shortcut at `{path}`"),
    );
  }

  #[test]
  fn load_and_save() {
    let (_tempdir, root) = tempdir();

    assert_eq!(
      AskSettings::load(&root).unwrap(),
      AskSettings {
        shortcut: Some(AskShortcut::default()),
      },
    );

    for shortcut in [None, Some("Control+KeyA".parse().unwrap())] {
      let settings = AskSettings { shortcut };

      settings.save(&root).unwrap();

      assert_eq!(AskSettings::load(&root).unwrap(), settings);
    }
  }
}
