use super::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Command {
  Back,
  Forward,
  NewChat,
  Reload,
  Search,
  Settings,
}

impl Command {
  const ALL: [Self; 6] = [
    Self::Back,
    Self::Forward,
    Self::NewChat,
    Self::Reload,
    Self::Search,
    Self::Settings,
  ];

  fn accelerator(self) -> &'static str {
    match self {
      Self::Back => "CmdOrCtrl+[",
      Self::Forward => "CmdOrCtrl+]",
      Self::NewChat => "CmdOrCtrl+Shift+O",
      Self::Reload => "CmdOrCtrl+R",
      Self::Search => "CmdOrCtrl+K",
      Self::Settings => "CmdOrCtrl+,",
    }
  }

  pub(crate) fn from_id(id: &str) -> Option<Self> {
    Self::ALL.into_iter().find(|command| command.id() == id)
  }

  fn id(self) -> &'static str {
    match self {
      Self::Back => "back",
      Self::Forward => "forward",
      Self::NewChat => "new-chat",
      Self::Reload => "reload",
      Self::Search => "search",
      Self::Settings => "settings",
    }
  }

  pub(crate) fn item(self, app: &AppHandle) -> tauri::Result<MenuItem<Wry>> {
    MenuItemBuilder::with_id(self.id(), self.label())
      .accelerator(self.accelerator())
      .build(app)
  }

  fn label(self) -> &'static str {
    match self {
      Self::Back => "Back",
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
      Self::NewChat | Self::Search | Self::Settings => window.eval(format!(
        "window.dispatchEvent(new CustomEvent('lab:command', {{ detail: '{}' }}));",
        self.id(),
      )),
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
