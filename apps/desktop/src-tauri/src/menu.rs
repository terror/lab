use super::*;

pub(crate) fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
  let lab = SubmenuBuilder::new(app, "Lab").about(Some(AboutMetadata::default()));

  let lab = if updates::configured(app.config()) {
    lab.item(&Command::CheckForUpdates.item(app)?)
  } else {
    lab
  };

  let lab = lab.separator().item(&Command::Settings.item(app)?);

  let lab = if tauri::is_dev() {
    lab
  } else {
    lab.item(&Command::UseAnother.item(app)?)
  };

  let lab = lab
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
    .separator()
    .item(&Command::Find.item(app)?)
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

#[tauri::command]
pub(crate) fn set_shortcuts(
  app: AppHandle,
  shortcuts: BTreeMap<String, String>,
) -> tauri::Result<()> {
  let Some(menu) = app.menu() else {
    return Ok(());
  };

  for item in menu.items()? {
    let Some(submenu) = item.as_submenu() else {
      continue;
    };

    for (id, shortcut) in &shortcuts {
      if let Some(item) = submenu.get(id.as_str())
        && let Some(item) = item.as_menuitem()
      {
        item.set_accelerator(Some(shortcut))?;
      }
    }
  }

  Ok(())
}
