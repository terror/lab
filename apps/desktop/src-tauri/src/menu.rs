use super::*;

pub(crate) fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
  let lab = SubmenuBuilder::new(app, "Lab").about(Some(AboutMetadata::default()));

  let lab = if updates::configured(app.config()) {
    lab.item(&Command::CheckForUpdates.item(app)?)
  } else {
    lab
  };

  let lab = lab
    .separator()
    .item(&Command::Settings.item(app)?)
    .separator()
    .services()
    .separator()
    .hide()
    .hide_others()
    .show_all()
    .separator()
    .quit()
    .build()?;

  let file = SubmenuBuilder::new(app, "File")
    .item(&Command::NewChat.item(app)?)
    .item(&Command::Search.item(app)?)
    .separator()
    .close_window()
    .build()?;

  let edit = SubmenuBuilder::new(app, "Edit")
    .undo()
    .redo()
    .separator()
    .cut()
    .copy()
    .paste()
    .select_all()
    .build()?;

  let view = SubmenuBuilder::new(app, "View")
    .item(&Command::Back.item(app)?)
    .item(&Command::Forward.item(app)?)
    .item(&Command::Reload.item(app)?)
    .separator()
    .fullscreen()
    .build()?;

  let window = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, "Window")
    .minimize()
    .maximize()
    .separator()
    .bring_all_to_front()
    .build()?;

  MenuBuilder::new(app)
    .items(&[&lab, &file, &edit, &view, &window])
    .build()
}
