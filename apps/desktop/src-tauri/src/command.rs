use super::*;

#[derive(Clone, Copy, Debug, EnumString, IntoStaticStr, PartialEq)]
#[strum(serialize_all = "kebab-case")]
pub(crate) enum Command {
  Back,
  CheckForUpdates,
  Find,
  Forward,
  NewChat,
  Open,
  Reload,
  Search,
  Settings,
  UseAnother,
}

impl Command {
  fn accelerator(self) -> Option<&'static str> {
    match self {
      Self::Back => Some("CmdOrCtrl+["),
      Self::CheckForUpdates | Self::Open | Self::UseAnother => None,
      Self::Find => Some("CmdOrCtrl+F"),
      Self::Forward => Some("CmdOrCtrl+]"),
      Self::NewChat => Some("CmdOrCtrl+N"),
      Self::Reload => Some("CmdOrCtrl+R"),
      Self::Search => Some("CmdOrCtrl+K"),
      Self::Settings => Some("CmdOrCtrl+,"),
    }
  }

  pub(crate) fn item(self, app: &AppHandle) -> tauri::Result<MenuItem<Wry>> {
    let item = MenuItemBuilder::with_id(<&str>::from(self), self.label());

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
      Self::Find => "Find",
      Self::Forward => "Forward",
      Self::NewChat => "New chat",
      Self::Open => "Open Lab",
      Self::Reload => "Reload",
      Self::Search => "Search",
      Self::Settings => "Settings…",
      Self::UseAnother => "Use another Lab…",
    }
  }

  pub(crate) fn run(self, window: &WebviewWindow) -> tauri::Result<()> {
    match self {
      Self::Back => window.eval("history.back();"),
      Self::Forward => window.eval("history.forward();"),
      Self::CheckForUpdates | Self::Find | Self::NewChat | Self::Search | Self::Settings => {
        show(window)?;
        emit(window, "lab:command", <&str>::from(self))
      }
      Self::Open => show(window),
      Self::Reload => window.reload(),
      Self::UseAnother => {
        show(window)?;
        window.navigate(connect::page())
      }
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn ids_round_trip() {
    #[track_caller]
    fn case(id: &str, expected: Command) {
      assert_eq!(id.parse::<Command>(), Ok(expected));
      assert_eq!(<&str>::from(expected), id);
    }

    case("check-for-updates", Command::CheckForUpdates);
    case("find", Command::Find);
    case("new-chat", Command::NewChat);
    case("search", Command::Search);
    case("settings", Command::Settings);
    case("use-another", Command::UseAnother);
  }
}
