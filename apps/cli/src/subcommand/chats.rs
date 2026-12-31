use super::*;

mod delete;
mod read;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Move a chat to the trash")]
  Delete(delete::Delete),
  #[command(about = "Read a chat")]
  Read(read::Read),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct Chats {
  #[command(subcommand)]
  command: Option<Command>,
}

impl Chats {
  pub(crate) fn run(self, lab: Lab) -> Result {
    match self.command {
      None => Subcommand::Help.run(),
      Some(Command::Delete(delete)) => delete.run(&lab),
      Some(Command::Read(read)) => read.run(&lab),
    }
  }
}
