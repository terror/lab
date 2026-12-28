use super::*;

#[tauri::command]
pub(crate) fn computer_cancel(jobs: State<Jobs>, id: Option<&str>) {
  match id {
    Some(id) => jobs.cancel(id),
    None => jobs.cancel_all(),
  }
}

#[tauri::command]
pub(crate) async fn computer_choose(
  app: AppHandle,
  window: WebviewWindow,
) -> ComputerResult<Option<Device>> {
  let config = config_dir(&app)?;

  let settings = Settings::load(&config)?;

  let start = match &settings.folder {
    Some(folder) => folder.clone(),
    None => home_dir(&app)?,
  };

  let Some(chosen) = rfd::AsyncFileDialog::new()
    .set_directory(start)
    .set_parent(&window)
    .set_title("Choose the folder Lab can work in. Its commands run as you.")
    .pick_folder()
    .await
  else {
    return Ok(None);
  };

  let folder = filesystem::canonicalize(&decode_path(chosen.path().into())?)?;

  let settings = Settings {
    folder: Some(folder),
    on: true,
    ..settings
  };

  settings.save(&config)?;

  Ok(Some(settings.into()))
}

#[tauri::command]
pub(crate) async fn computer_device(app: AppHandle) -> ComputerResult<Device> {
  Ok(Settings::load(&config_dir(&app)?)?.into())
}

#[tauri::command]
pub(crate) async fn computer_leave(app: AppHandle, jobs: State<'_, Jobs>) -> ComputerResult {
  let config = config_dir(&app)?;

  Settings {
    on: false,
    ..Settings::load(&config)?
  }
  .save(&config)?;

  jobs.cancel_all();

  Ok(())
}

#[tauri::command(async)]
pub(crate) fn computer_list(app: AppHandle, path: &str, limit: usize) -> ComputerResult<Listing> {
  folder(&app)?.list(path, limit)
}

#[tauri::command(async)]
pub(crate) fn computer_read(app: AppHandle, path: &str, limit: u64) -> ComputerResult<Base64> {
  folder(&app)?.read(path, limit).map(Base64)
}

#[tauri::command(async)]
pub(crate) fn computer_run(
  app: AppHandle,
  jobs: State<Jobs>,
  window: WebviewWindow,
  id: String,
  command: &str,
  timeout_ms: u64,
) -> ComputerResult {
  let job = jobs.start(&folder(&app)?.root, &id, command)?;

  let jobs = jobs.inner().clone();

  thread::spawn(move || {
    let report = {
      let id = id.clone();

      move |progress| {
        if let Err(error) = (ProgressEvent { id: &id, progress }).emit(&window) {
          eprintln!("error: failed to report on command `{id}`: {error}");
        }
      }
    };

    jobs.wait(&id, job, Duration::from_millis(timeout_ms), report);
  });

  Ok(())
}

#[tauri::command(async)]
pub(crate) fn computer_search(
  app: AppHandle,
  path: &str,
  pattern: Option<&str>,
  glob: Option<&str>,
  limit: usize,
) -> ComputerResult<Listing> {
  folder(&app)?.search(path, pattern, glob, limit)
}

#[tauri::command(async)]
pub(crate) fn computer_write(app: AppHandle, path: &str, content: Base64) -> ComputerResult {
  folder(&app)?.write(path, &content.0)
}

fn config_dir(app: &AppHandle) -> ComputerResult<Utf8PathBuf> {
  decode_path(app.path().app_config_dir()?)
}

fn decode_path(path: PathBuf) -> ComputerResult<Utf8PathBuf> {
  Utf8PathBuf::from_path_buf(path)
    .ok()
    .context(computer_error::Unicode)
}

fn folder(app: &AppHandle) -> ComputerResult<Folder> {
  Ok(Folder {
    home: home_dir(app)?,
    root: Settings::load(&config_dir(app)?)?
      .shared_folder()
      .context(computer_error::Off)?,
  })
}

fn home_dir(app: &AppHandle) -> ComputerResult<Utf8PathBuf> {
  decode_path(app.path().home_dir()?)
}
