use super::*;

pub(crate) struct Help(clap::Command);

impl Help {
  const GROUPS: [(&str, &[&str]); 14] = [
    (
      "Run Lab",
      &[
        "start",
        "stop",
        "restart",
        "update",
        "address",
        "logs",
        "uninstall",
      ],
    ),
    ("Check on it", &["status", "doctor", "usage"]),
    ("Back up", &["backup", "backups", "restore"]),
    ("Add to it", &["computer", "dictation", "searxng"]),
    ("Chats", &["ask", "chats", "search", "trash"]),
    ("Projects", &["projects"]),
    ("Apps and files", &["apps", "documents", "library"]),
    ("What Lab knows", &["memory", "skills", "connectors"]),
    ("Scheduled tasks", &["schedules"]),
    ("People", &["people"]),
    ("Models", &["models", "providers"]),
    ("Settings", &["settings"]),
    ("Your own scripts", &["sdk"]),
    ("This computer", &["sign-in", "sign-out"]),
  ];
  const ONLY_ELSEWHERE: [&str; 2] = ["sign-in", "sign-out"];
  const ONLY_HERE: [&str; 13] = [
    "address",
    "backup",
    "backups",
    "computer",
    "dictation",
    "doctor",
    "logs",
    "restart",
    "restore",
    "searxng",
    "start",
    "stop",
    "uninstall",
  ];

  fn lines(command: &clap::Command, path: &str) -> Vec<(String, String)> {
    let path = format!("{path}{}", command.get_name());

    let mut arguments = command.get_positionals().collect::<Vec<&clap::Arg>>();

    arguments.sort_by_key(|argument| argument.get_index());

    let signature = iter::once(path.clone())
      .chain(arguments.into_iter().map(ToString::to_string))
      .collect::<Vec<String>>()
      .join(" ");

    let about = command
      .get_about()
      .map_or_else(String::new, ToString::to_string);

    let mut subcommands = command.get_subcommands().collect::<Vec<&clap::Command>>();

    subcommands.sort_by_key(|command| command.get_name());

    iter::once((signature, about))
      .chain(
        subcommands
          .into_iter()
          .flat_map(|command| Self::lines(command, &format!("{path} "))),
      )
      .collect()
  }

  pub(crate) fn new(operations: &Operations) -> Self {
    Self(operations.extend(Arguments::command()))
  }
}

impl Display for Help {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let hidden = if Installation::exists() {
      Self::ONLY_ELSEWHERE.as_slice()
    } else {
      Self::ONLY_HERE.as_slice()
    };

    let more = self
      .0
      .get_subcommands()
      .filter(|command| !command.is_hide_set())
      .map(clap::Command::get_name)
      .filter(|name| !Self::GROUPS.iter().any(|(_, names)| names.contains(name)))
      .collect::<Vec<&str>>();

    let groups = Self::GROUPS
      .into_iter()
      .map(|(title, names)| (title, names.to_vec()))
      .chain(iter::once(("More", more)))
      .map(|(title, names)| {
        let lines = names
          .iter()
          .filter(|name| !hidden.contains(name))
          .filter_map(|name| self.0.find_subcommand(name))
          .flat_map(|command| Self::lines(command, ""))
          .collect::<Vec<(String, String)>>();

        (title, lines)
      })
      .collect::<Vec<(&str, Vec<(String, String)>)>>();

    let width = groups
      .iter()
      .flat_map(|(_, lines)| lines)
      .map(|(signature, _)| signature.width())
      .max()
      .unwrap_or_default();

    writeln!(f, "Usage: {Program} COMMAND")?;

    for (title, lines) in groups {
      if lines.is_empty() {
        continue;
      }

      writeln!(f)?;
      writeln!(f, "{title}")?;

      for (signature, about) in lines {
        writeln!(f, "  {signature:<width$}  {about}")?;
      }
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn every_command_is_in_a_group() {
    let mut grouped = Help::GROUPS
      .iter()
      .flat_map(|(_, names)| *names)
      .copied()
      .collect::<Vec<&str>>();

    grouped.sort_unstable();

    let command = Operations::load().extend(Arguments::command());

    let mut names = command
      .get_subcommands()
      .filter(|command| !command.is_hide_set())
      .map(clap::Command::get_name)
      .collect::<Vec<&str>>();

    names.sort_unstable();

    assert_eq!(names, grouped);
  }
}
