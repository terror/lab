use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct AskShortcut(String);

impl AskShortcut {
  const DEFAULT: &str = "Alt+Shift+Space";

  pub(crate) fn shortcut(&self) -> Shortcut {
    self.0.parse().unwrap()
  }
}

impl Default for AskShortcut {
  fn default() -> Self {
    Self(Self::DEFAULT.into())
  }
}

impl Display for AskShortcut {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for AskShortcut {
  type Err = AskShortcutError;

  fn from_str(keys: &str) -> Result<Self, Self::Err> {
    let shortcut = keys
      .parse::<Shortcut>()
      .map_err(|_| AskShortcutError::Keys { keys: keys.into() })?;

    ensure! {
      shortcut.mods.intersects(Modifiers::ALT | Modifiers::CONTROL),
      ask_shortcut_error::Modifier { keys },
    }

    Ok(Self(keys.into()))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn default_is_a_shortcut() {
    let shortcut = AskShortcut::default();

    assert_eq!(
      shortcut.to_string().parse::<AskShortcut>(),
      Ok(shortcut.clone()),
    );

    assert_eq!(
      shortcut.shortcut(),
      Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::Space),
    );
  }

  #[test]
  fn from_str_errors() {
    #[track_caller]
    fn case(keys: &str, expected: AskShortcutError) {
      assert_eq!(keys.parse::<AskShortcut>(), Err(expected));
    }

    case(
      "Alt+foo",
      AskShortcutError::Keys {
        keys: "Alt+foo".into(),
      },
    );
    case(
      "CmdOrCtrl+KeyC",
      AskShortcutError::Modifier {
        keys: "CmdOrCtrl+KeyC".into(),
      },
    );
    case(
      "KeyC",
      AskShortcutError::Modifier {
        keys: "KeyC".into(),
      },
    );
  }
}
