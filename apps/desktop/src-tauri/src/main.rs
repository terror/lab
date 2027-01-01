use {
  self::{
    activity::Activity, ask::Asking, ask_error::AskError, ask_settings::AskSettings,
    ask_shortcut::AskShortcut, ask_shortcut_error::AskShortcutError, base64::Base64, chat::Chat,
    closing::Closing, command::Command, computer_error::ComputerError, connect_error::ConnectError,
    connection::Connection, device::Device, display_path::DisplayPath, entry::Entry,
    filesystem_error::FilesystemError, folder::Folder, frame::Frame, job::Job, jobs::Jobs,
    line_match::LineMatch, listing::Listing, menu::menu, menu_bar::MenuBar, notifications::Opened,
    permission::Permission, position::Position, progress::Progress, progress_event::ProgressEvent,
    prompt::Prompt, prompts::Prompts, requests::Requests, server::Server,
    server_error::ServerError, settings::Settings, sharing::Sharing, status::Status,
    stored_settings::StoredSettings, updates::Updates, visible::Visible, work::Work,
  },
  ::base64::{DecodeError, display::Base64Display, prelude::*},
  camino::{Utf8Component, Utf8Path, Utf8PathBuf},
  ignore::{DirEntry, WalkBuilder, overrides::OverrideBuilder},
  objc2::{
    MainThreadMarker, ffi, msg_send,
    rc::Retained,
    runtime::{AnyClass, AnyObject, Bool, Imp, Sel},
    sel,
  },
  objc2_app_kit::NSWritingToolsBehavior,
  objc2_core_location::CLLocation,
  objc2_foundation::{
    NSDictionary, NSNumber, NSObjectProtocol, NSString, NSUserDefaults, ns_string,
  },
  objc2_web_kit::WKWebViewConfiguration,
  regex::Regex,
  rustix::process::{Pid, Signal, kill_process_group},
  serde::{Deserialize, Serialize, Serializer},
  serde_with::{DeserializeFromStr, SerializeDisplay},
  snafu::{OptionExt, ResultExt, Snafu, ensure},
  std::{
    collections::BTreeMap,
    fmt::{self, Display, Formatter},
    fs::{self, File, Metadata},
    io::{self, PipeReader, Read},
    iter, mem,
    os::unix::process::{CommandExt, ExitStatusExt},
    path::{Path, PathBuf},
    process::{self, Child, ExitStatus, Stdio},
    ptr,
    str::FromStr,
    sync::{
      Arc, Mutex, MutexGuard, PoisonError,
      atomic::{self, AtomicBool},
      mpsc::{self, RecvTimeoutError},
    },
    thread,
    time::{Duration, Instant},
  },
  strum::{EnumString, IntoStaticStr},
  tauri::{
    AppHandle, Config, Manager, RunEvent, State, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
    image::Image,
    menu::{
      AboutMetadata, Menu, MenuBuilder, MenuItem, MenuItemBuilder, SubmenuBuilder,
      WINDOW_SUBMENU_ID,
    },
    tray::{TrayIcon, TrayIconBuilder},
    utils::config::{BackgroundThrottlingPolicy, FrontendDist},
    webview::{DownloadEvent, NewWindowResponse, PageLoadEvent},
  },
  tauri_plugin_deep_link::DeepLinkExt,
  tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState},
  tauri_plugin_window_state::StateFlags,
  ureq::{
    Agent, ResponseExt,
    tls::{RootCerts, TlsConfig},
  },
  uuid::Uuid,
};

#[cfg(test)]
use {self::test::tempdir, tauri_plugin_global_shortcut::Code, tempfile::TempDir};

mod activity;
mod ask;
mod ask_error;
mod ask_settings;
mod ask_shortcut;
mod ask_shortcut_error;
mod base64;
mod chat;
mod closing;
mod command;
mod computer;
mod computer_error;
mod connect;
mod connect_error;
mod connection;
mod device;
mod display_path;
mod entry;
mod filesystem;
mod filesystem_error;
mod folder;
mod frame;
mod job;
mod jobs;
mod line_match;
mod listing;
mod location;
mod menu;
mod menu_bar;
mod notifications;
mod permission;
mod position;
mod progress;
mod progress_event;
mod prompt;
mod prompts;
mod requests;
mod server;
mod server_error;
mod settings;
mod sharing;
mod status;
mod stored_settings;
#[cfg(test)]
mod test;
mod updates;
mod visible;
mod work;

const BRIDGE: &str =
  "window.labDesktop = { invoke: (...args) => window.__TAURI_INTERNALS__.invoke(...args) };";

const WINDOW: &str = "main";

type AskResult<T = ()> = Result<T, AskError>;

type ComputerResult<T = ()> = Result<T, ComputerError>;

type ConnectResult<T = ()> = Result<T, ConnectError>;

type FilesystemResult<T = ()> = Result<T, FilesystemError>;

fn disable_autocorrect(defaults: &NSUserDefaults) {
  unsafe {
    defaults.registerDefaults(&NSDictionary::<NSString, AnyObject>::from_slices(
      &[ns_string!("WebAutomaticSpellingCorrectionEnabled")],
      &[&NSNumber::new_bool(false)],
    ));
  }
}

fn disallow_writing_tools_affordance(class: &AnyClass) -> bool {
  unsafe extern "C-unwind" fn disallow(_this: *mut AnyObject, _selector: Sel) -> Bool {
    Bool::NO
  }

  unsafe {
    ffi::class_addMethod(
      ptr::from_ref(class).cast_mut(),
      sel!(allowsWritingToolsAffordance),
      mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel) -> Bool, Imp>(disallow),
      c"B@:".as_ptr(),
    )
  }
  .as_bool()
}

fn emit(window: &WebviewWindow, event: &str, detail: &str) -> tauri::Result<()> {
  window.eval(format!(
    "window.dispatchEvent(new CustomEvent({}, {{ detail: {} }}));",
    serde_json::Value::from(event),
    serde_json::Value::from(detail),
  ))
}

fn external(url: &Url) -> bool {
  matches!(url.scheme(), "http" | "https" | "mailto" | "tel")
}

fn handed_over(url: &Url) -> Option<String> {
  let (_, token) = url.query_pairs().find(|(name, _)| name == "token")?;

  (url.host_str() == Some("signed-in")
    && !token.is_empty()
    && token.chars().all(|c| c.is_ascii_alphanumeric()))
  .then(|| token.into_owned())
}

fn keep_loading(window: WebviewWindow, origin: Url, loaded: Arc<AtomicBool>) {
  thread::spawn(move || {
    while !loaded.load(atomic::Ordering::Relaxed) {
      thread::sleep(Duration::from_secs(3));

      if window.url().is_err()
        && let Err(error) = window.navigate(origin.clone())
      {
        eprintln!("error: failed to load `{origin}`: {error}");
      }
    }
  });
}

fn main() {
  let requests = Requests::default();

  let mut context = tauri::generate_context!();

  if !tauri::is_dev() {
    let server = saved_server(context.config()).unwrap_or_else(|error| {
      eprintln!("error: failed to load the server: {error}");
      None
    });

    context.config_mut().build.frontend_dist = Some(FrontendDist::Url(
      server.map_or_else(connect::page, Url::from),
    ));
  }

  tauri::Builder::default()
    .plugin(tauri_plugin_deep_link::init())
    .plugin(tauri_plugin_global_shortcut::Builder::new().build())
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_denylist(&[ask::WINDOW])
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
        .build(),
    )
    .manage(Asking::default())
    .manage(Closing::default())
    .manage(Jobs(requests.clone()))
    .manage(Opened::default())
    .manage(Prompts::new(requests.clone()))
    .manage(Updates::default())
    .manage(requests)
    .register_uri_scheme_protocol(connect::SCHEME, |_context, _request| connect::respond())
    .invoke_handler(tauri::generate_handler![
      ask::ask_close,
      ask::ask_open,
      ask::ask_shortcut,
      ask::change_ask_shortcut,
      computer::computer_ask,
      computer::computer_cancel,
      computer::computer_choose,
      computer::computer_device,
      computer::computer_leave,
      computer::computer_list,
      computer::computer_read,
      computer::computer_run,
      computer::computer_search,
      computer::computer_write,
      connect::connect,
      connect::server,
      location::locate,
      menu::set_shortcuts,
      menu_bar::show_activity,
      menu_bar::show_chats,
      notifications::notification_permission,
      notifications::notify,
      notifications::request_notifications,
      updates::check_for_update,
      updates::install_update,
    ])
    .menu(menu)
    .on_menu_event(|app, event| {
      let id = event.id().as_ref();

      if let Some(tag) = Chat::tag_from_id(id)
        && let Err(error) = notifications::open(app, tag)
      {
        eprintln!("error: failed to open chat `{tag}`: {error}");
      }

      if let Ok(command) = id.parse::<Command>()
        && let Some(window) = app.get_webview_window(WINDOW)
        && let Err(error) = command.run(&window)
      {
        eprintln!("error: failed to run `{command:?}`: {error}");
      }
    })
    .on_window_event(|window, event| match event {
      WindowEvent::CloseRequested { api, .. } => {
        api.prevent_close();

        let closed = if window.label() == ask::WINDOW {
          ask::close(window.app_handle())
        } else {
          closing::close(window)
        };

        if let Err(error) = closed {
          eprintln!("error: failed to close the window: {error}");
        }
      }
      WindowEvent::Focused(true) if window.label() == WINDOW => ask::leave(window.app_handle()),
      _ => {}
    })
    .setup(|app| {
      disable_autocorrect(&NSUserDefaults::standardUserDefaults());

      notifications::listen(app.handle());

      app.manage(MenuBar::new(app.handle())?);

      if updates::configured(app.config()) {
        app
          .handle()
          .plugin(tauri_plugin_updater::Builder::new().build())?;
      }

      let origin = origin(app.config()).ok_or("the Lab server origin is not a URL")?;

      let loaded = Arc::new(AtomicBool::new(false));

      let main_thread = MainThreadMarker::new().ok_or("setup must run on the main thread")?;

      let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::default())
        .title("Lab")
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 480.0)
        .hidden_title(true)
        .background_throttling(BackgroundThrottlingPolicy::Throttle)
        .disable_drag_drop_handler()
        .with_webview_configuration(webview_configuration(main_thread))
        .initialization_script(BRIDGE)
        .on_download(|webview, event| {
          if let DownloadEvent::Finished { url, success, .. } = event {
            if !success {
              eprintln!("error: failed to download `{url}`");
            }

            if let Some(window) = webview.app_handle().get_webview_window(WINDOW)
              && let Err(error) = emit(
                &window,
                "lab:download",
                if success { "saved" } else { "failed" },
              )
            {
              eprintln!("error: failed to announce the download of `{url}`: {error}");
            }
          }

          true
        })
        .on_navigation({
          let origin = origin.clone();

          move |url| stays_or_opens(url, &origin)
        })
        .on_new_window(|url, _features| {
          open(&url);
          NewWindowResponse::Deny
        })
        .on_page_load({
          let loaded = loaded.clone();

          move |window, payload| {
            loaded.store(true, atomic::Ordering::Relaxed);

            match payload.event() {
              PageLoadEvent::Finished => {
                if let Err(error) = notifications::deliver(&window) {
                  eprintln!("error: failed to open a notification: {error}");
                }
              }
              PageLoadEvent::Started => window.state::<Opened>().start(),
            }
          }
        })
        .build()?;

      closing::listen(&window)?;

      ask::listen(app.handle());

      if let Err(error) = ask::start(app.handle()) {
        eprintln!("error: failed to register the ask shortcut: {error}");
      }

      keep_loading(window.clone(), origin, loaded);

      window.with_webview(|webview| {
        let webview = unsafe { &*webview.inner().cast::<AnyObject>() };

        if !disallow_writing_tools_affordance(unsafe { msg_send![webview, class] }) {
          eprintln!("error: failed to hide Write with Siri");
        }
      })?;

      let handle = app.handle().clone();

      app.deep_link().on_open_url(move |event| {
        if let Some(token) = event.urls().iter().find_map(handed_over)
          && let Err(error) = sign_in(&handle, &token)
        {
          eprintln!("error: failed to finish signing in: {error}");
        }
      });

      Ok(())
    })
    .build(context)
    .expect("error: failed to run lab")
    .run(|app, event| {
      if let RunEvent::Exit = event {
        app.state::<Requests>().cancel_all();
      }

      if let RunEvent::Reopen { .. } = event
        && let Some(window) = app.get_webview_window(WINDOW)
        && let Err(error) = show(&window)
      {
        eprintln!("error: failed to show the window: {error}");
      }
    });
}

fn open(url: &Url) {
  if !external(url) {
    eprintln!("error: refusing to open `{url}`");
  } else if let Err(error) = tauri_plugin_opener::open_url(url, None::<&str>) {
    eprintln!("error: failed to open `{url}`: {error}");
  }
}

fn origin(config: &Config) -> Option<Url> {
  if tauri::is_dev() {
    return config.build.dev_url.clone();
  }

  match &config.build.frontend_dist {
    Some(FrontendDist::Url(url)) => Some(url.clone()),
    _ => None,
  }
}

fn running_server(config: &Config) -> Option<Server> {
  origin(config).and_then(|url| url.as_str().parse::<Server>().ok())
}

fn saved_server(config: &Config) -> ConnectResult<Option<Server>> {
  let Some(dir) = dirs::config_dir().and_then(|dir| Utf8PathBuf::from_path_buf(dir).ok()) else {
    return Ok(None);
  };

  Ok(Connection::load(&dir.join(&config.identifier))?.server)
}

fn show(window: &WebviewWindow) -> tauri::Result<()> {
  window.state::<Closing>().cancel();

  window.show()?;
  window.unminimize()?;
  window.set_focus()
}

fn sign_in(app: &AppHandle, token: &str) -> tauri::Result<()> {
  let Some(window) = app.get_webview_window(WINDOW) else {
    return Ok(());
  };

  show(&window)?;

  emit(&window, "lab:signed-in", token)
}

fn stays(url: &Url, origin: &Url) -> bool {
  matches!(url.scheme(), "about" | "blob" | "data" | connect::SCHEME)
    || url.origin() == origin.origin()
}

fn stays_or_opens(url: &Url, origin: &Url) -> bool {
  let inside = stays(url, origin);

  if !inside {
    open(url);
  }

  inside
}

fn webview_configuration(main_thread: MainThreadMarker) -> Retained<WKWebViewConfiguration> {
  let configuration = unsafe { WKWebViewConfiguration::new(main_thread) };

  if configuration.respondsToSelector(sel!(setWritingToolsBehavior:)) {
    let () =
      unsafe { msg_send![&configuration, setWritingToolsBehavior: NSWritingToolsBehavior::None] };
  }

  configuration
}

#[cfg(test)]
mod tests {
  use {
    super::*,
    objc2::{class, runtime::ClassBuilder},
  };

  #[test]
  fn disable_autocorrect_registers_a_default() {
    fn autocorrect(defaults: &NSUserDefaults) -> Option<bool> {
      defaults
        .objectForKey(ns_string!("WebAutomaticSpellingCorrectionEnabled"))
        .map(|value| value.downcast::<NSNumber>().unwrap().as_bool())
    }

    let defaults = NSUserDefaults::standardUserDefaults();

    assert_eq!(autocorrect(&defaults), None);

    disable_autocorrect(&defaults);

    assert_eq!(autocorrect(&defaults), Some(false));
  }

  #[test]
  fn disallow_writing_tools_affordance_overrides_the_superclass() {
    unsafe extern "C-unwind" fn allow(_this: *mut AnyObject, _selector: Sel) -> Bool {
      Bool::YES
    }

    fn allowed(class: &AnyClass) -> bool {
      let object = unsafe { msg_send![class, new] };
      let object = unsafe { Retained::<AnyObject>::from_raw(object) }.unwrap();

      unsafe { msg_send![&object, allowsWritingToolsAffordance] }
    }

    let mut foo = ClassBuilder::new(c"Foo", class!(NSObject)).unwrap();

    unsafe {
      foo.add_method(
        sel!(allowsWritingToolsAffordance),
        allow as unsafe extern "C-unwind" fn(_, _) -> _,
      );
    }

    let foo = foo.register();
    let bar = ClassBuilder::new(c"Bar", foo).unwrap().register();

    assert!(allowed(bar));

    assert!(disallow_writing_tools_affordance(bar));

    assert!(allowed(foo));
    assert!(!allowed(bar));
  }

  #[test]
  fn external_schemes() {
    #[track_caller]
    fn case(url: &str, expected: bool) {
      assert_eq!(external(&url.parse::<Url>().unwrap()), expected);
    }

    case("http://foo", true);
    case("https://foo", true);
    case("mailto:foo@bar", true);
    case("tel:+1", true);
    case("file:///foo", false);
    case("smb://foo/bar", false);
    case("vscode://foo", false);
  }

  #[test]
  fn handed_over_tokens() {
    #[track_caller]
    fn case(url: &str, expected: Option<&str>) {
      assert_eq!(
        handed_over(&url.parse::<Url>().unwrap()).as_deref(),
        expected
      );
    }

    case("foo://signed-in?token=bar1", Some("bar1"));
    case("foo://signed-in?token=", None);
    case("foo://signed-in?token=bar'", None);
    case("foo://signed-in", None);
    case("foo://baz?token=bar", None);
  }

  #[test]
  fn navigation_stays_on_the_server() {
    #[track_caller]
    fn case(url: &str, expected: bool) {
      assert_eq!(
        stays(
          &url.parse::<Url>().unwrap(),
          &"https://foo".parse::<Url>().unwrap()
        ),
        expected
      );
    }

    case("https://foo/bar", true);
    case("about:srcdoc", true);
    case("blob:https://foo/bar", true);
    case("lab-connect://localhost/", true);
    case("https://foo.bar", false);
    case("http://foo", false);
    case("https://foo:8080", false);
  }
}
