use super::*;

#[derive(Clone, Copy, Debug, EnumString, IntoStaticStr, PartialEq)]
#[strum(serialize_all = "kebab-case")]
pub(crate) enum Profile {
  Computer,
  Searxng,
  Speech,
}

impl Profile {
  pub(crate) fn command(self) -> &'static str {
    match self {
      Self::Computer => "computer",
      Self::Searxng => "searxng",
      Self::Speech => "dictation",
    }
  }

  pub(crate) fn name(self) -> &'static str {
    self.into()
  }
}

impl Display for Profile {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    f.write_str(match self {
      Self::Computer => "Lab’s computer",
      Self::Searxng => "SearXNG",
      Self::Speech => "The speech server",
    })
  }
}
