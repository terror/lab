use super::*;

mod address;
mod computer;
mod dictation;
mod help;
mod inside;
mod logs;
mod restart;
mod restore;
mod searxng;
mod start;
mod stop;
mod switch;
mod uninstall;
mod update;

#[derive(clap::Subcommand)]
pub(crate) enum Subcommand {
  #[command(about = "See the address people open Lab at, or change it")]
  Address(address::Address),
  #[command(about = "Give Lab a computer for code and files, or turn it off")]
  Computer(computer::Computer),
  #[command(about = "Write down what people say here, or turn it off")]
  Dictation(dictation::Dictation),
  #[command(hide = true)]
  Help,
  #[command(external_subcommand)]
  Inside(Vec<OsString>),
  #[command(about = "Show what Lab is doing")]
  Logs,
  #[command(about = "Stop Lab and start it again")]
  Restart,
  #[command(about = "Go back to a backup", hide = true)]
  Restore(restore::Restore),
  #[command(about = "Search the web with your own SearXNG, update it or turn it off")]
  Searxng(searxng::Searxng),
  #[command(about = "Start Lab")]
  Start,
  #[command(about = "Stop Lab")]
  Stop,
  #[command(hide = true)]
  Switch(switch::Switch),
  #[command(about = "Delete Lab, but keep your backups")]
  Uninstall(uninstall::Uninstall),
  #[command(about = "Update Lab to the latest version")]
  Update(update::Update),
}

impl Subcommand {
  pub(crate) fn run(self, installation: Installation) -> Result {
    match self {
      Self::Address(address) => address.run(installation),
      Self::Computer(computer) => computer.run(installation),
      Self::Dictation(dictation) => dictation.run(installation),
      Self::Help => help::run(installation),
      Self::Inside(arguments) => inside::run(arguments, installation),
      Self::Logs => logs::run(installation),
      Self::Restart => restart::run(installation),
      Self::Restore(restore) => restore.run(installation),
      Self::Searxng(searxng) => searxng.run(installation),
      Self::Start => start::run(installation),
      Self::Stop => stop::run(installation),
      Self::Switch(switch) => switch.run(installation),
      Self::Uninstall(uninstall) => uninstall.run(installation),
      Self::Update(update) => update.run(installation),
    }
  }
}
