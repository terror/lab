use super::*;

#[derive(Deserialize)]
pub(crate) struct Operations {
  commands: Vec<Operation>,
}

impl Operations {
  const EMBEDDED: &str = include_str!("../commands.json");

  pub(crate) fn command(&self, command: clap::Command) -> clap::Command {
    self.commands.iter().fold(command, |command, operation| {
      let [group, verb @ ..] = operation.command.as_slice() else {
        return command;
      };

      let command = if command.find_subcommand(group).is_some() {
        command
      } else {
        command.subcommand(clap::Command::new(group.clone()))
      };

      command.mut_subcommand(group.clone(), |group| match verb {
        [] => operation.command(group),
        [verb, ..] => group.subcommand(operation.command(clap::Command::new(verb.clone()))),
      })
    })
  }

  pub(crate) fn find<'a>(&self, matches: &'a ArgMatches) -> Option<(&Operation, &'a ArgMatches)> {
    let mut matches = matches;
    let mut path = Vec::new();

    while let Some((name, next)) = matches.subcommand() {
      matches = next;
      path.push(name);
    }

    self
      .commands
      .iter()
      .find(|operation| operation.command == path)
      .map(|operation| (operation, matches))
  }

  pub(crate) fn load(server: Option<String>) -> Self {
    server
      .and_then(|server| {
        let response = agent()
          .get(format!("{server}/api/commands"))
          .config()
          .timeout_global(Some(Duration::from_secs(3)))
          .build()
          .call()
          .ok()?;

        serde_json::from_reader(response.into_body().into_reader()).ok()
      })
      .unwrap_or_else(|| serde_json::from_str(Self::EMBEDDED).unwrap())
  }
}
