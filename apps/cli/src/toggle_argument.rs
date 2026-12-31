use super::*;

#[derive(Parser)]
pub(crate) struct ToggleArgument {
  #[arg(
    default_value = "on",
    help = "Turn it on or off",
    hide_default_value = true,
    value_name = "off"
  )]
  pub(crate) toggle: Toggle,
}
