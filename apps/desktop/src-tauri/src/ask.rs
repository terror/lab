use {
  super::*,
  block2::RcBlock,
  objc2_app_kit::{
    NSApplication, NSApplicationActivationOptions, NSApplicationDidResignActiveNotification,
    NSRunningApplication, NSWindow, NSWindowCollectionBehavior, NSWorkspace,
  },
  objc2_foundation::{NSNotification, NSNotificationCenter},
  std::ptr::NonNull,
  tauri::{LogicalSize, PhysicalPosition, PhysicalSize},
};

const SIZE: LogicalSize<f64> = LogicalSize::new(760.0, 600.0);

const TOP: f64 = 0.18;

pub(crate) const WINDOW: &str = "ask";

#[derive(Default)]
pub(crate) struct Asking(Mutex<Option<i32>>);

impl Asking {
  fn replace(&self, pid: Option<i32>) -> Option<i32> {
    mem::replace(
      &mut *self.0.lock().unwrap_or_else(PoisonError::into_inner),
      pid,
    )
  }
}

fn activate(pid: i32) {
  let Some(previous) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) else {
    return;
  };

  if let Some(main_thread) = MainThreadMarker::new() {
    let app = NSApplication::sharedApplication(main_thread);

    if app.respondsToSelector(sel!(yieldActivationToApplication:)) {
      app.yieldActivationToApplication(&previous);
    }
  }

  previous.activateWithOptions(NSApplicationActivationOptions::empty());
}

#[tauri::command]
pub(crate) fn ask_close(app: AppHandle) -> tauri::Result<()> {
  close(&app)
}

#[tauri::command]
pub(crate) fn ask_open(app: AppHandle, tag: Option<&str>) -> tauri::Result<()> {
  hide(&app)?;

  if let Some(tag) = tag {
    return notifications::open(&app, tag);
  }

  show_main(&app)
}

#[tauri::command]
pub(crate) fn ask_shortcut(app: AppHandle) -> AskResult<Option<AskShortcut>> {
  Ok(AskSettings::load(&computer::config_dir(&app)?)?.shortcut)
}

fn build(app: &AppHandle) -> tauri::Result<WebviewWindow> {
  let main_thread = MainThreadMarker::new().ok_or(tauri::Error::WindowNotFound)?;

  let origin = origin(app.config()).ok_or(tauri::Error::WindowNotFound)?;

  let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("ask".into()))
    .title("Ask Lab")
    .inner_size(SIZE.width, SIZE.height)
    .accept_first_mouse(true)
    .always_on_top(true)
    .decorations(false)
    .disable_drag_drop_handler()
    .resizable(false)
    .shadow(false)
    .transparent(true)
    .visible(false)
    .with_webview_configuration(webview_configuration(main_thread))
    .initialization_script(bridge())
    .initialization_script("document.documentElement.dataset.window = 'ask';")
    .on_navigation(move |url| stays_or_opens(url, &origin))
    .on_new_window(|url, _features| {
      open(&url);
      NewWindowResponse::Deny
    })
    .build()?;

  unsafe { &*window.ns_window()?.cast::<NSWindow>() }.setCollectionBehavior(
    NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::FullScreenAuxiliary,
  );

  Ok(window)
}

#[tauri::command]
pub(crate) fn change_ask_shortcut(app: AppHandle, shortcut: Option<AskShortcut>) -> AskResult {
  let dir = computer::config_dir(&app)?;

  let old = AskSettings::load(&dir)?.shortcut;

  if let Some(shortcut) = &shortcut {
    register(&app, shortcut)?;
  }

  let new = shortcut.as_ref().map(AskShortcut::shortcut);

  AskSettings { shortcut }.save(&dir)?;

  if let Some(old) = old.map(|old| old.shortcut())
    && Some(old) != new
    && app.global_shortcut().is_registered(old)
  {
    app.global_shortcut().unregister(old)?;
  }

  Ok(())
}

pub(crate) fn close(app: &AppHandle) -> tauri::Result<()> {
  if let Some(pid) = hide(app)? {
    activate(pid);
  }

  Ok(())
}

fn hide(app: &AppHandle) -> tauri::Result<Option<i32>> {
  if let Some(window) = app.get_webview_window(WINDOW) {
    window.hide()?;
  }

  Ok(app.state::<Asking>().replace(None))
}

pub(crate) fn leave(app: &AppHandle) {
  if let Some(window) = app.get_webview_window(WINDOW)
    && !window.is_focused().unwrap_or_default()
    && let Err(error) = hide(app)
  {
    eprintln!("error: failed to hide the message box: {error}");
  }
}

pub(crate) fn listen(app: &AppHandle) {
  let app = app.clone();

  let resigned = RcBlock::new(move |_: NonNull<NSNotification>| {
    if let Err(error) = hide(&app) {
      eprintln!("error: failed to hide the message box: {error}");
    }
  });

  unsafe {
    NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
      Some(NSApplicationDidResignActiveNotification),
      None,
      None,
      &resigned,
    );
  }
}

fn place(
  monitor: PhysicalPosition<i32>,
  size: PhysicalSize<u32>,
  window: PhysicalSize<u32>,
) -> PhysicalPosition<f64> {
  PhysicalPosition::new(
    f64::from(monitor.x) + (f64::from(size.width) - f64::from(window.width)) / 2.0,
    f64::from(monitor.y) + f64::from(size.height) * TOP,
  )
}

fn register(app: &AppHandle, shortcut: &AskShortcut) -> AskResult {
  let shortcut = shortcut.shortcut();

  if app.global_shortcut().is_registered(shortcut) {
    return Ok(());
  }

  app
    .global_shortcut()
    .on_shortcut(shortcut, |app, _shortcut, event| {
      if event.state == ShortcutState::Pressed
        && let Err(error) = toggle(app)
      {
        eprintln!("error: failed to open the message box: {error}");
      }
    })?;

  Ok(())
}

fn show_main(app: &AppHandle) -> tauri::Result<()> {
  match app.get_webview_window(super::WINDOW) {
    Some(window) => show(&window),
    None => Ok(()),
  }
}

pub(crate) fn start(app: &AppHandle) -> AskResult {
  match AskSettings::load(&computer::config_dir(app)?)?.shortcut {
    Some(shortcut) => register(app, &shortcut),
    None => Ok(()),
  }
}

fn toggle(app: &AppHandle) -> tauri::Result<()> {
  if running_server(app.config()).is_none() {
    return show_main(app);
  }

  let window = match app.get_webview_window(WINDOW) {
    Some(window) if window.is_visible()? => return close(app),
    Some(window) => window,
    None => build(app)?,
  };

  if window.url().is_err()
    && let Some(origin) = origin(app.config())
    && let Ok(url) = origin.join(WINDOW)
  {
    window.navigate(url)?;
  }

  let previous = NSWorkspace::sharedWorkspace()
    .frontmostApplication()
    .map(|previous| previous.processIdentifier())
    .filter(|pid| u32::try_from(*pid) != Ok(process::id()));

  app.state::<Asking>().replace(previous);

  let cursor = app.cursor_position()?;

  let monitor = match app.monitor_from_point(cursor.x, cursor.y)? {
    Some(monitor) => Some(monitor),
    None => app.primary_monitor()?,
  };

  if let Some(monitor) = monitor {
    window.set_position(place(
      *monitor.position(),
      *monitor.size(),
      SIZE.to_physical(monitor.scale_factor()),
    ))?;
  }

  window.show()?;
  window.set_focus()
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn asking_forgets_the_previous_app() {
    let asking = Asking::default();

    assert_eq!(asking.replace(Some(1)), None);
    assert_eq!(asking.replace(None), Some(1));
    assert_eq!(asking.replace(None), None);
  }

  #[test]
  fn place_centers_the_window_on_its_monitor() {
    assert_eq!(
      place(
        PhysicalPosition::new(-1000, 100),
        PhysicalSize::new(1000, 500),
        PhysicalSize::new(600, 400),
      ),
      PhysicalPosition::new(-800.0, 190.0),
    );
  }
}
