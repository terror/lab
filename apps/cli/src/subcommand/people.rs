use super::*;

mod invite;
mod limit;
mod link;
mod remove;
mod restore;
mod suspend;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Invite someone")]
  Invite(invite::InvitePerson),
  #[command(about = "Set how many dollars someone can spend a month")]
  Limit(limit::Limit),
  #[command(about = "Get a link to set a password, yours if you leave out the email")]
  Link(link::Link),
  #[command(about = "Remove someone, or cancel their invite")]
  Remove(remove::Remove),
  #[command(about = "Give someone their access back")]
  Restore(restore::Restore),
  #[command(about = "Pause someone’s access")]
  Suspend(suspend::Suspend),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct PeopleCommand {
  #[command(subcommand)]
  command: Option<Command>,
}

impl PeopleCommand {
  fn list(lab: &Lab) -> Result {
    let People {
      invites,
      members,
      removed,
    } = People::load(&lab.api()?)?;

    let members = members.into_iter().map(|person| {
      vec![
        person.email.clone(),
        person.name.clone(),
        person.access().into(),
        person.spent.to_string(),
        person
          .limit
          .map_or_else(|| "None".into(), |limit| limit.to_string()),
      ]
    });

    let invites = invites
      .into_iter()
      .map(|invite| vec![invite.email, String::new(), "Invited".into()]);

    let removed = removed.into_iter().map(|person| {
      let access = format!("Removed, deleted on {}", person.deleted_on());
      vec![person.email, person.name, access]
    });

    println!(
      "{}",
      Table {
        empty: "Nobody uses Lab yet",
        headings: &["Email", "Name", "Access", "This month", "Limit"],
        rows: members.chain(invites).chain(removed).collect(),
      },
    )
  }

  pub(crate) fn run(self, lab: Lab) -> Result {
    match self.command {
      None => Self::list(&lab),
      Some(Command::Invite(invite)) => invite.run(&lab),
      Some(Command::Limit(limit)) => limit.run(&lab),
      Some(Command::Link(link)) => link.run(&lab),
      Some(Command::Remove(remove)) => remove.run(&lab),
      Some(Command::Restore(restore)) => restore.run(&lab),
      Some(Command::Suspend(suspend)) => suspend.run(&lab),
    }
  }
}
