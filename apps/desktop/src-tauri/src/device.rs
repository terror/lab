use super::*;

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Device {
  pub(crate) ask: bool,
  pub(crate) folder: Option<Utf8PathBuf>,
  pub(crate) id: Uuid,
  pub(crate) name: String,
}

impl Device {
  const DEFAULT_NAME: &str = "Mac";

  pub(crate) fn name() -> String {
    process::Command::new("/usr/sbin/scutil")
      .args(["--get", "ComputerName"])
      .output()
      .ok()
      .and_then(|output| String::from_utf8(output.stdout).ok())
      .map(|name| name.trim().to_owned())
      .filter(|name| !name.is_empty())
      .unwrap_or_else(|| Self::DEFAULT_NAME.into())
  }
}

impl From<Settings> for Device {
  fn from(Settings { id, sharing }: Settings) -> Self {
    Self {
      ask: !sharing.trusted(),
      folder: match sharing {
        Sharing::Never | Sharing::Off { .. } => None,
        Sharing::On { folder, .. } => Some(folder),
      },
      id,
      name: Self::name(),
    }
  }
}
