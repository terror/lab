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

  if Connection::load(&dir, None)?.server.as_ref() == Some(&server) {
    return Ok(window.navigate(server.into())?);
  }

  app.state::<Requests>().cancel_all();

  Settings::forget(&dir)?;

  Connection {
    server: Some(server),
  }
  .save(&dir)?;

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
pub(crate) fn server(app: AppHandle) -> ConnectResult<Option<Server>> {
  Ok(Connection::load(&computer::config_dir(&app)?, None)?.server)
}
