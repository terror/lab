#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use {
  self::{command::Command, menu::menu},
  tauri::{
    AppHandle, Config, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
    menu::{
      AboutMetadata, Menu, MenuBuilder, MenuItem, MenuItemBuilder, SubmenuBuilder,
      WINDOW_SUBMENU_ID,
    },
    utils::config::FrontendDist,
    webview::NewWindowResponse,
  },
  tauri_plugin_deep_link::DeepLinkExt,
};

mod command;
mod menu;

const WINDOW: &str = "main";

fn external(url: &Url) -> bool {
  matches!(url.scheme(), "http" | "https" | "mailto")
}

fn handed_over(url: &Url) -> Option<String> {
  let (_, token) = url.query_pairs().find(|(name, _)| name == "token")?;

  (url.host_str() == Some("signed-in")
    && !token.is_empty()
    && token.chars().all(|c| c.is_ascii_alphanumeric()))
  .then(|| token.into_owned())
}

fn main() {
  tauri::Builder::default()
    .plugin(tauri_plugin_deep_link::init())
    .plugin(tauri_plugin_window_state::Builder::default().build())
    .menu(menu)
    .on_menu_event(|app, event| {
      if let Some(command) = Command::from_id(event.id().as_ref())
        && let Some(window) = app.get_webview_window(WINDOW)
        && let Err(error) = command.run(&window)
      {
        eprintln!("error: failed to run `{command:?}`: {error}");
      }
    })
    .setup(|app| {
      let origin = origin(app.config()).ok_or("the Lab server origin is not a URL")?;

      WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::default())
        .title("Lab")
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 480.0)
        .initialization_script("window.labDesktop = true;")
        .on_navigation(move |url| {
          let inside = stays(url, &origin);

          if !inside {
            open(url);
          }

          inside
        })
        .on_new_window(|url, _features| {
          open(&url);
          NewWindowResponse::Deny
        })
        .build()?;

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
    .run(tauri::generate_context!())
    .expect("error: failed to run lab");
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

fn sign_in(app: &AppHandle, token: &str) -> tauri::Result<()> {
  let Some(window) = app.get_webview_window(WINDOW) else {
    return Ok(());
  };

  window.eval(format!(
    "window.dispatchEvent(new CustomEvent('lab:signed-in', {{ detail: '{token}' }}));"
  ))?;

  window.set_focus()
}

fn stays(url: &Url, origin: &Url) -> bool {
  matches!(url.scheme(), "about" | "blob" | "data") || url.origin() == origin.origin()
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn external_schemes() {
    #[track_caller]
    fn case(url: &str, expected: bool) {
      assert_eq!(external(&url.parse::<Url>().unwrap()), expected);
    }

    case("http://foo", true);
    case("https://foo", true);
    case("mailto:foo@bar", true);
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
    case("https://foo.bar", false);
    case("http://foo", false);
    case("https://foo:8080", false);
  }
}
