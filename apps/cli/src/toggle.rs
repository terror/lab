use super::*;

#[derive(Clone, Copy, Debug, Default, PartialEq, ValueEnum)]
pub(crate) enum Toggle {
  Off,
  #[default]
  On,
}
