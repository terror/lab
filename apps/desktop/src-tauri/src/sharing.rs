use super::*;

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Sharing {
  Never,
  Off { folder: Utf8PathBuf },
  On { folder: Utf8PathBuf, trusted: bool },
}

impl Sharing {
  pub(crate) fn folder(&self) -> Option<&Utf8Path> {
    match self {
      Self::Never => None,
      Self::Off { folder } | Self::On { folder, .. } => Some(folder),
    }
  }

  pub(crate) fn leave(self) -> Self {
    match self {
      Self::Never => Self::Never,
      Self::Off { folder } | Self::On { folder, .. } => Self::Off { folder },
    }
  }

  pub(crate) fn share(self, folder: Utf8PathBuf) -> Self {
    Self::On {
      trusted: self.trusted() && self.folder() == Some(&folder),
      folder,
    }
  }

  pub(crate) fn trust(self, trusted: bool) -> Self {
    match self {
      Self::Never | Self::Off { .. } => self,
      Self::On { folder, .. } => Self::On { folder, trusted },
    }
  }

  pub(crate) fn trusted(&self) -> bool {
    matches!(self, Self::On { trusted: true, .. })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn leave() {
    assert_eq!(Sharing::Never.leave(), Sharing::Never);
    assert_eq!(on("foo", true).leave(), off("foo"));
  }

  fn off(folder: &str) -> Sharing {
    Sharing::Off {
      folder: folder.into(),
    }
  }

  fn on(folder: &str, trusted: bool) -> Sharing {
    Sharing::On {
      folder: folder.into(),
      trusted,
    }
  }

  #[test]
  fn share_keeps_trust_only_for_the_same_folder() {
    #[track_caller]
    fn case(sharing: Sharing, trusted: bool) {
      assert_eq!(sharing.share("foo".into()), on("foo", trusted));
    }

    case(Sharing::Never, false);
    case(off("foo"), false);
    case(on("foo", false), false);
    case(on("foo", true), true);
    case(on("bar", true), false);
  }

  #[test]
  fn trust_needs_a_shared_folder() {
    assert_eq!(Sharing::Never.trust(true), Sharing::Never);
    assert_eq!(off("foo").trust(true), off("foo"));
    assert_eq!(on("foo", false).trust(true), on("foo", true));
  }
}
