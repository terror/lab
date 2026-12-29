use super::*;

#[derive(Deserialize, Serialize)]
pub(crate) struct StoredSettings {
  folder: Option<Utf8PathBuf>,
  id: Uuid,
  on: bool,
  #[serde(default)]
  trusted: bool,
}

impl From<Settings> for StoredSettings {
  fn from(Settings { id, sharing }: Settings) -> Self {
    Self {
      folder: sharing.folder().map(Into::into),
      id,
      on: matches!(sharing, Sharing::On { .. }),
      trusted: sharing.trusted(),
    }
  }
}

impl From<StoredSettings> for Settings {
  fn from(stored: StoredSettings) -> Self {
    let StoredSettings {
      folder,
      id,
      on,
      trusted,
    } = stored;

    let sharing = match folder {
      None => Sharing::Never,
      Some(folder) if on => Sharing::On { folder, trusted },
      Some(folder) => Sharing::Off { folder },
    };

    Self { id, sharing }
  }
}
