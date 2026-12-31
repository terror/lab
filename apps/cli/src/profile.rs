use super::*;

#[derive(Clone, Copy, Debug, IntoStaticStr)]
#[strum(serialize_all = "kebab-case")]
pub(crate) enum Profile {
  Computer,
  Searxng,
  Speech,
}

impl Profile {
  pub(crate) fn name(self) -> &'static str {
    self.into()
  }

  pub(crate) fn pull_policy(self) -> &'static str {
    match self {
      Self::Computer | Self::Speech => "missing",
      Self::Searxng => "always",
    }
  }
}
