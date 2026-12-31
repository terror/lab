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
}
