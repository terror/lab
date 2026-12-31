use super::*;

pub(crate) struct Operations(Vec<Operation>);

impl Operations {
  pub(crate) fn extend(&self, command: clap::Command) -> clap::Command {
    self.0.iter().fold(command, |command, operation| {
      let [group, verb @ ..] = operation.command.as_slice() else {
        return command;
      };

      let command = if command.find_subcommand(group).is_some() {
        command
      } else {
        command.subcommand(clap::Command::new(group.clone()))
      };

      command.mut_subcommand(group, |group| match verb {
        [] => operation.describe(group),
        [verb, ..] => group.subcommand(operation.describe(clap::Command::new(verb.clone()))),
      })
    })
  }

  pub(crate) fn find<'a>(&self, matches: &'a ArgMatches) -> Option<(&Operation, &'a ArgMatches)> {
    let mut command = Vec::new();
    let mut matches = matches;

    while let Some((name, next)) = matches.subcommand() {
      command.push(name);
      matches = next;
    }

    self
      .0
      .iter()
      .find(|operation| operation.command == command)
      .map(|operation| (operation, matches))
  }

  pub(crate) fn load() -> Self {
    Self(serde_json::from_str(include_str!("../commands.json")).unwrap())
  }
}
