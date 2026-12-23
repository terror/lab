use super::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Command {
  Back,
  CheckForUpdates,
  Forward,
  NewChat,
  Reload,
  Search,
  Settings,
}

impl Command {
  const ALL: [Self; 7] = [
    Self::Back,
    Self::CheckForUpdates,
    Self::Forward,
    Self::NewChat,
    Self::Reload,
    Self::Search,
    Self::Settings,
  ];

  fn accelerator(self) -> Option<&'static str> {
    match self {
      Self::Back => Some("CmdOrCtrl+["),
      Self::CheckForUpdates => None,
      Self::Forward => Some("CmdOrCtrl+]"),
      Self::NewChat => Some("CmdOrCtrl+Shift+O"),
      Self::Reload => Some("CmdOrCtrl+R"),
      Self::Search => Some("CmdOrCtrl+K"),
      Self::Settings => Some("CmdOrCtrl+,"),
    }
  }

  pub(crate) fn from_id(id: &str) -> Option<Self> {
    Self::ALL.into_iter().find(|command| command.id() == id)
  }

  fn id(self) -> &'static str {
    match self {
      Self::Back => "back",
      Self::CheckForUpdates => "check-for-updates",
      Self::Forward => "forward",
      Self::NewChat => "new-chat",
      Self::Reload => "reload",
      Self::Search => "search",
      Self::Settings => "settings",
    }
  }

  pub(crate) fn item(self, app: &AppHandle) -> tauri::Result<MenuItem<Wry>> {
    let item = MenuItemBuilder::with_id(self.id(), self.label());

    match self.accelerator() {
      Some(accelerator) => item.accelerator(accelerator),
      None => item,
    }
    .build(app)
  }

  fn label(self) -> &'static str {
    match self {
      Self::Back => "Back",
      Self::CheckForUpdates => "Check for updates…",
      Self::Forward => "Forward",
      Self::NewChat => "New chat",
      Self::Reload => "Reload",
      Self::Search => "Search",
      Self::Settings => "Settings…",
    }
  }

  pub(crate) fn run(self, window: &WebviewWindow) -> tauri::Result<()> {
    match self {
      Self::Back => window.eval("history.back();"),
      Self::Forward => window.eval("history.forward();"),
      Self::CheckForUpdates | Self::NewChat | Self::Search | Self::Settings => {
        show(window)?;
        emit(window, "lab:command", self.id())
      }
      Self::Reload => window.reload(),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn ids_round_trip() {
    for command in Command::ALL {
      assert_eq!(Command::from_id(command.id()), Some(command));
    }

    assert_eq!(Command::from_id("foo"), None);
  }
}
