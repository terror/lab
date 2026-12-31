use super::*;

mod read;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Read a chat")]
  Read(read::Read),
}

#[derive(Parser)]
pub(crate) struct Chats {
  #[command(subcommand)]
  command: Command,
}

impl Chats {
  pub(crate) fn run(self, lab: Lab) -> Result {
    match self.command {
      Command::Read(read) => read.run(&lab),
    }
  }
}
