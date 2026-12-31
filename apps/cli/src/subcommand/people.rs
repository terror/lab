use super::*;

mod invite;
mod link;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Invite someone")]
  Invite(invite::InvitePerson),
  #[command(about = "Get a link to set a password, yours if you leave out the email")]
  Link(link::Link),
}

#[derive(Parser)]
pub(crate) struct PeopleCommand {
  #[command(subcommand)]
  command: Command,
}

impl PeopleCommand {
  pub(crate) fn run(self, lab: Lab) -> Result {
    match self.command {
      Command::Invite(invite) => invite.run(&lab),
      Command::Link(link) => link.run(&lab),
    }
  }
}
