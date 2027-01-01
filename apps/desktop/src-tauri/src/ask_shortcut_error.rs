use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum AskShortcutError {
  #[snafu(display("`{keys}` is not a shortcut"))]
  Keys { keys: String },
  #[snafu(display("`{keys}` has neither Option nor Control"))]
  Modifier { keys: String },
}
