use {super::*, tauri::ipc::Invoke};

macro_rules! commands {
  ($($module:ident::$name:ident),* $(,)?) => {
    pub(crate) const COMMANDS: &[&str] = &[$(stringify!($name)),*];

    pub(crate) fn build() -> impl Fn(Invoke) -> bool + Send + Sync + 'static {
      tauri::generate_handler![$($module::$name),*]
    }
  };
}

commands![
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
];
