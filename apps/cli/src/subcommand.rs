use super::*;

mod address;
mod ask;
mod backup;
mod backups;
mod chats;
mod computer;
mod dictation;
mod doctor;
mod help;
mod logs;
mod models;
mod people;
mod providers;
mod restart;
mod restore;
mod schedules;
mod search;
mod searxng;
mod start;
mod status;
mod stop;
mod switch;
mod uninstall;
mod update;
mod usage;

#[derive(clap::Subcommand)]
pub(crate) enum Subcommand {
  #[command(about = "See the address people open Lab at, or change it")]
  Address(address::Address),
  #[command(about = "Ask Lab something")]
  Ask(ask::Ask),
  #[command(about = "Back up Lab now")]
  Backup,
  #[command(about = "See your backups, the newest last")]
  Backups,
  #[command(about = "See your latest chats")]
  Chats(chats::Chats),
  #[command(about = "Give Lab a computer for code and files, or turn it off")]
  Computer(computer::Computer),
  #[command(about = "Write down what people say here, or turn it off")]
  Dictation(dictation::Dictation),
  #[command(about = "Check that everything works, and how to fix what doesn’t")]
  Doctor,
  #[command(hide = true)]
  Help,
  #[command(about = "Show what Lab is doing")]
  Logs,
  #[command(about = "See the models people can use")]
  Models(models::Models),
  #[command(about = "See who uses Lab")]
  People(people::PeopleCommand),
  #[command(about = "See what’s connected, or everything that can be")]
  Providers(providers::Providers),
  #[command(about = "Stop Lab and start it again")]
  Restart,
  #[command(about = "Go back to a backup")]
  Restore(restore::Restore),
  #[command(about = "See your scheduled tasks")]
  Schedules(schedules::Schedules),
  #[command(about = "Search your chats")]
  Search(search::Search),
  #[command(about = "Search the web with your own SearXNG, update it or turn it off")]
  Searxng(searxng::Searxng),
  #[command(about = "Start Lab")]
  Start,
  #[command(about = "See the version, address and default model")]
  Status,
  #[command(about = "Stop Lab")]
  Stop,
  #[command(hide = true)]
  Switch(switch::Switch),
  #[command(about = "Delete Lab, but keep your backups")]
  Uninstall(uninstall::Uninstall),
  #[command(about = "Update Lab to the latest version")]
  Update(update::Update),
  #[command(about = "See what your chats used lately")]
  Usage(usage::UsageCommand),
}

impl Subcommand {
  pub(crate) fn run(self, installation: Installation) -> Result {
    match self {
      Self::Address(address) => address.run(installation),
      Self::Ask(ask) => ask.run(installation),
      Self::Backup => backup::run(installation),
      Self::Backups => backups::run(installation),
      Self::Chats(chats) => chats.run(installation),
      Self::Computer(computer) => computer.run(installation),
      Self::Dictation(dictation) => dictation.run(installation),
      Self::Doctor => doctor::run(installation),
      Self::Help => help::run(),
      Self::Logs => logs::run(installation),
      Self::Models(models) => models.run(installation),
      Self::People(people) => people.run(installation),
      Self::Providers(providers) => providers.run(installation),
      Self::Restart => restart::run(installation),
      Self::Restore(restore) => restore.run(installation),
      Self::Schedules(schedules) => schedules.run(installation),
      Self::Search(search) => search.run(installation),
      Self::Searxng(searxng) => searxng.run(installation),
      Self::Start => start::run(installation),
      Self::Status => status::run(installation),
      Self::Stop => stop::run(installation),
      Self::Switch(switch) => switch.run(installation),
      Self::Uninstall(uninstall) => uninstall.run(installation),
      Self::Update(update) => update.run(installation),
      Self::Usage(usage) => usage.run(installation),
    }
  }
}
