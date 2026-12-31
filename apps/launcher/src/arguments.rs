use super::*;

#[derive(Parser)]
#[command(bin_name = "./lab", disable_help_subcommand = true)]
pub(crate) struct Arguments {
  #[command(subcommand)]
  subcommand: Option<Subcommand>,
}

impl Arguments {
  pub(crate) fn read() -> Self {
    match Self::try_parse() {
      Err(err) if err.kind() == ErrorKind::DisplayHelp && env::args_os().len() == 2 => {
        Self { subcommand: None }
      }
      Err(err) => err.exit(),
      Ok(arguments) => arguments,
    }
  }

  pub(crate) fn run(self) -> Result {
    self
      .subcommand
      .unwrap_or(Subcommand::Help)
      .run(Installation::load()?)
  }
}
