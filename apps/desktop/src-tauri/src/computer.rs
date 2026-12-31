use super::*;

async fn allow(
  app: &AppHandle,
  id: &str,
  window: &WebviewWindow,
  prompt: impl FnOnce(&Folder) -> ComputerResult<Prompt>,
) -> ComputerResult<Folder> {
  let folder = folder(app)?;

  if Settings::load(&config_dir(app)?)?.sharing.trusted() {
    app.state::<Requests>().approve(id);
    return Ok(folder);
  }

  let prompt = prompt(&folder)?;

  ensure! {
    app.state::<Prompts>().ask(id, window, prompt).await?,
    computer_error::Declined,
  }

  Ok(folder)
}

#[tauri::command]
pub(crate) async fn computer_ask(
  app: AppHandle,
  prompts: State<'_, Prompts>,
  requests: State<'_, Requests>,
  window: WebviewWindow,
  ask: bool,
) -> ComputerResult<Device> {
  let config = config_dir(&app)?;

  let trusted = !ask
    && prompts
      .ask("ask", &window, Prompt::trust(&folder(&app)?.root))
      .await?
    && requests.claim("ask").is_ok();

  Ok(Settings::update(&config, |sharing| sharing.trust(trusted))?.into())
}

#[tauri::command]
pub(crate) fn computer_cancel(requests: State<Requests>, id: Option<&str>) {
  if let Some(id) = id {
    requests.cancel(id);
  } else {
    requests.cancel_all();
  }
}

#[tauri::command]
pub(crate) async fn computer_choose(
  app: AppHandle,
  window: WebviewWindow,
) -> ComputerResult<Option<Device>> {
  let config = config_dir(&app)?;

  let start = match Settings::load(&config)?.sharing.folder() {
    Some(folder) => folder.into(),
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

  let settings = Settings::update(&config, |sharing| sharing.share(folder))?;

  Ok(Some(settings.into()))
}

#[tauri::command]
pub(crate) async fn computer_device(app: AppHandle) -> ComputerResult<Device> {
  Ok(Settings::load(&config_dir(&app)?)?.into())
}

#[tauri::command]
pub(crate) async fn computer_leave(
  app: AppHandle,
  requests: State<'_, Requests>,
) -> ComputerResult {
  Settings::update(&config_dir(&app)?, Sharing::leave)?;

  requests.cancel_all();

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

#[tauri::command]
pub(crate) async fn computer_run(
  app: AppHandle,
  jobs: State<'_, Jobs>,
  window: WebviewWindow,
  id: String,
  command: String,
  timeout_ms: u64,
) -> ComputerResult {
  let folder = allow(&app, &id, &window, |folder| {
    Ok(Prompt::command(folder, &command))
  })
  .await?;

  let job = jobs.start(&folder.root, &id, &command)?;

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
  folder(&app)?.search(path, pattern, glob, limit, Listing::TIME)
}

#[tauri::command]
pub(crate) async fn computer_write(
  app: AppHandle,
  requests: State<'_, Requests>,
  window: WebviewWindow,
  id: String,
  path: String,
  content: Base64,
) -> ComputerResult {
  let before = folder(&app)?.current(&path)?;

  let folder = allow(&app, &id, &window, |folder| {
    Prompt::write(folder, &path, before.as_deref(), &content.0)
  })
  .await?;

  requests.claim(&id)?;

  folder.replace(&path, before.as_deref(), &content.0)
}

pub(crate) fn config_dir(app: &AppHandle) -> ComputerResult<Utf8PathBuf> {
  decode_path(app.path().app_config_dir()?)
}

fn decode_path(path: PathBuf) -> ComputerResult<Utf8PathBuf> {
  Utf8PathBuf::from_path_buf(path)
    .ok()
    .context(computer_error::Unicode)
}

fn folder(app: &AppHandle) -> ComputerResult<Folder> {
  let Sharing::On { folder: root, .. } = Settings::load(&config_dir(app)?)?.sharing else {
    return Err(computer_error::Off.build());
  };

  Ok(Folder {
    home: home_dir(app)?,
    root,
  })
}

fn home_dir(app: &AppHandle) -> ComputerResult<Utf8PathBuf> {
  decode_path(app.path().home_dir()?)
}
