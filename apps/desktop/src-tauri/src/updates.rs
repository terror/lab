use {
  super::*,
  std::sync::{Mutex, PoisonError},
  tauri::State,
  tauri_plugin_updater::{Update, UpdaterExt},
};

struct Download {
  bytes: Vec<u8>,
  update: Update,
}

#[derive(Default)]
pub(crate) struct Updates(Mutex<Option<Download>>);

impl Updates {
  fn downloaded(&self, version: &str) -> bool {
    self
      .0
      .lock()
      .unwrap_or_else(PoisonError::into_inner)
      .as_ref()
      .is_some_and(|download| download.update.version == version)
  }

  fn install(&self) -> tauri_plugin_updater::Result<bool> {
    let download = self.0.lock().unwrap_or_else(PoisonError::into_inner);

    let Some(Download { bytes, update }) = download.as_ref() else {
      return Ok(false);
    };

    update.install(bytes)?;

    Ok(true)
  }

  fn store(&self, download: Download) {
    *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(download);
  }
}

#[tauri::command]
pub(crate) async fn check_for_update(
  app: AppHandle,
  updates: State<'_, Updates>,
) -> tauri_plugin_updater::Result<Option<String>> {
  if !configured(app.config()) {
    return Ok(None);
  }

  let Some(update) = app.updater()?.check().await? else {
    return Ok(None);
  };

  let version = update.version.clone();

  if !updates.downloaded(&version) {
    let bytes = update.download(|_, _| {}, || {}).await?;

    updates.store(Download { bytes, update });
  }

  Ok(Some(version))
}

pub(crate) fn configured(config: &Config) -> bool {
  config.plugins.0.contains_key("updater")
}

#[tauri::command]
pub(crate) async fn install_update(
  app: AppHandle,
  updates: State<'_, Updates>,
) -> tauri_plugin_updater::Result<()> {
  if updates.install()? {
    app.request_restart();
  }

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn only_released_builds_update() {
    #[track_caller]
    fn case(config: &str, expected: bool) {
      assert_eq!(
        configured(&serde_json::from_str::<Config>(config).unwrap()),
        expected
      );
    }

    case(include_str!("../tauri.conf.json"), false);
    case(
      r#"{ "identifier": "foo", "plugins": { "updater": {} } }"#,
      true,
    );
  }
}
