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
mod sign_in;
mod sign_out;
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
  #[command(about = "Search the web with your own SearXNG, or turn it off")]
  Searxng(searxng::Searxng),
  #[command(about = "Sign in to a Lab on another computer")]
  SignIn(sign_in::SignIn),
  #[command(about = "Sign out on this computer")]
  SignOut,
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
  pub(crate) fn run(self) -> Result {
    match self {
      Self::Address(address) => address.run(),
      Self::Ask(ask) => ask.run(Lab::find()?),
      Self::Backup => backup::run(Installation::lock_settled()?),
      Self::Backups => backups::run(Installation::load()?),
      Self::Chats(chats) => chats.run(Lab::find()?),
      Self::Computer(computer) => computer.run(Installation::lock_settled()?),
      Self::Dictation(dictation) => dictation.run(Installation::lock_settled()?),
      Self::Doctor => doctor::run(Installation::load()?),
      Self::Help => help::run(),
      Self::Logs => logs::run(Installation::load()?),
      Self::Models(models) => models.run(Lab::find()?),
      Self::People(people) => people.run(Lab::find()?),
      Self::Providers(providers) => providers.run(Lab::find()?),
      Self::Restart => restart::run(Installation::lock()?),
      Self::Restore(restore) => restore.run(Installation::lock_settled()?),
      Self::Schedules(schedules) => schedules.run(Lab::find()?),
      Self::Search(search) => search.run(Lab::find()?),
      Self::Searxng(searxng) => searxng.run(Installation::lock_settled()?),
      Self::SignIn(sign_in) => sign_in.run(),
      Self::SignOut => sign_out::run(),
      Self::Start => start::run(Installation::lock()?),
      Self::Status => status::run(Lab::find()?),
      Self::Stop => stop::run(&Installation::lock()?),
      Self::Switch(switch) => switch.run(Installation::lock()?),
      Self::Uninstall(uninstall) => uninstall.run(Installation::lock()?),
      Self::Update(update) => update.run(),
      Self::Usage(usage) => usage.run(Lab::find()?),
    }
  }
}
