use {
  super::*,
  tauri::http::{Response, header},
};

const PAGE: &str = include_str!("connect.html");

const POLICY: &str = "default-src 'none'; connect-src ipc: http://ipc.localhost; script-src 'unsafe-inline'; style-src 'unsafe-inline'";

pub(crate) const SCHEME: &str = "lab-connect";

#[tauri::command(async)]
pub(crate) fn connect(app: AppHandle, window: WebviewWindow, address: &str) -> ConnectResult {
  ensure! {
    window.url()?.scheme() == SCHEME,
    connect_error::Elsewhere,
  }

  let server = address.parse::<Server>()?.find()?;

  let dir = computer::config_dir(&app)?;

  let connection = Connection {
    server: Some(server.clone()),
  };

  if running_server(app.config()).as_ref() == Some(&server) {
    connection.save(&dir)?;
    return Ok(window.navigate(server.into())?);
  }

  app.state::<Requests>().cancel_all();

  Settings::forget(&dir)?;

  connection.save(&dir)?;

  Ok(updates::relaunch(&app)?)
}

pub(crate) fn page() -> Url {
  format!("{SCHEME}://localhost/").parse::<Url>().unwrap()
}

pub(crate) fn respond() -> Response<&'static [u8]> {
  Response::builder()
    .header(header::CONTENT_SECURITY_POLICY, POLICY)
    .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
    .body(PAGE.as_bytes())
    .unwrap()
}

#[tauri::command]
pub(crate) fn server(app: AppHandle) -> Option<Server> {
  running_server(app.config())
}
