use {
  super::*,
  std::{
    os::unix::process::CommandExt,
    process,
    sync::{Mutex, PoisonError},
  },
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

fn after_exit(pid: u32, program: &str) -> process::Command {
  let mut command = process::Command::new("/bin/sh");

  command
    .arg("-c")
    .arg(r#"while kill -0 "$0" 2>/dev/null; do sleep 0.1; done; exec "$@""#)
    .arg(pid.to_string())
    .arg(program)
    .process_group(0);

  command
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
    relaunch(&app)?;
  }

  Ok(())
}

fn relaunch(app: &AppHandle) -> tauri_plugin_updater::Result<()> {
  let executable = tauri::process::current_binary(&app.env())?;

  let bundle = executable
    .ancestors()
    .nth(3)
    .ok_or(tauri_plugin_updater::Error::FailedToDetermineExtractPath)?;

  after_exit(process::id(), "/usr/bin/open")
    .arg("-n")
    .arg(bundle)
    .stdin(process::Stdio::null())
    .stdout(process::Stdio::null())
    .stderr(process::Stdio::null())
    .spawn()?;

  app.exit(0);

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn after_exit_waits_for_the_process() {
    let mut foo = process::Command::new("cat")
      .stdin(process::Stdio::piped())
      .spawn()
      .unwrap();

    let mut bar = after_exit(foo.id(), "echo")
      .arg("bar baz")
      .stdout(process::Stdio::piped())
      .spawn()
      .unwrap();

    std::thread::sleep(std::time::Duration::from_millis(300));

    assert_eq!(bar.try_wait().unwrap(), None);

    foo.kill().unwrap();
    foo.wait().unwrap();

    assert_eq!(bar.wait_with_output().unwrap().stdout, b"bar baz\n");
  }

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
