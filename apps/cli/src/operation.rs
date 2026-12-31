use super::*;

#[derive(Deserialize)]
pub(crate) struct Operation {
  about: String,
  asks: Option<String>,
  pub(crate) command: Vec<String>,
  method: Method,
  name: String,
  parameters: Vec<Parameter>,
  path: String,
  set: Map<String, Value>,
}

impl Operation {
  const TEXT_LENGTH: usize = 500;

  pub(crate) fn add(&self, command: clap::Command) -> clap::Command {
    let [group, verb @ ..] = self.command.as_slice() else {
      return command;
    };

    let command = if command.find_subcommand(group).is_some() {
      command
    } else {
      command.subcommand(clap::Command::new(group.clone()))
    };

    command.mut_subcommand(group, |group| match verb {
      [] => self.describe(group),
      [verb, ..] => group.subcommand(self.describe(clap::Command::new(verb.clone()))),
    })
  }

  pub(crate) fn describe(&self, command: clap::Command) -> clap::Command {
    let command = command
      .about(self.about.clone())
      .arg_required_else_help(false)
      .args_conflicts_with_subcommands(true)
      .subcommand_required(false)
      .args(self.parameters.iter().map(Parameter::argument));

    if self.asks.is_none() {
      return command;
    }

    command.arg(
      clap::Arg::new("yes")
        .action(clap::ArgAction::SetTrue)
        .help("Go on without asking")
        .long("yes"),
    )
  }

  // `own` is what `lab` does by itself and `command` also has what came before.
  pub(crate) fn fits(&self, own: &clap::Command, command: &clap::Command) -> bool {
    let (group, verb) = match self.command.as_slice() {
      [group] => (group, None),
      [group, verb] => (group, Some(verb)),
      _ => return false,
    };

    let taken = own
      .find_subcommand(group)
      .is_some_and(|group| !group.has_subcommands())
      || command
        .find_subcommand(group)
        .is_some_and(|group| match verb {
          None => group.get_about().is_some(),
          Some(verb) => group.find_subcommand(verb).is_some(),
        });

    let names = self
      .parameters
      .iter()
      .map(|parameter| parameter.name.as_str())
      .collect::<BTreeSet<&str>>();

    !taken
      && names.len() == self.parameters.len()
      && !self
        .parameters
        .iter()
        .filter(|parameter| parameter.default.is_none())
        .rev()
        .skip(1)
        .any(Parameter::takes_words)
      && self
        .command
        .iter()
        .map(String::as_str)
        .chain(names)
        .all(is_name)
      && iter::once(&self.about)
        .chain(self.parameters.iter().map(|parameter| &parameter.about))
        .all(|text| text.len() <= Self::TEXT_LENGTH && !text.contains(char::is_control))
  }

  fn request(&self, matches: &ArgMatches) -> (String, Vec<(String, String)>, Map<String, Value>) {
    let mut body = self.set.clone();
    let mut path = self.path.clone();
    let mut query = Vec::new();

    for parameter in &self.parameters {
      let Some(value) = parameter.value(matches) else {
        continue;
      };

      match parameter.place {
        Place::Body => {
          body.insert(parameter.field.clone(), value);
        }
        Place::Path => {
          path = path.replace(&format!("{{{}}}", parameter.field), &encode(&plain(&value)));
        }
        Place::Query => {
          query.push((parameter.field.clone(), plain(&value)));
        }
      }
    }

    (path, query, body)
  }

  pub(crate) fn run(&self, lab: &Lab, matches: &ArgMatches) -> Result {
    if let Some(warning) = &self.asks
      && !matches.get_flag("yes")
    {
      println!("{warning}")?;
      confirm("YES")?;
    }

    let (path, query, body) = self.request(matches);

    println!(
      "{}",
      lab
        .api()?
        .command(&self.name, self.method, &path, &query, &Value::Object(body))?
    )
  }
}

fn encode(text: &str) -> String {
  text
    .bytes()
    .map(|byte| match byte {
      b'-' | b'_' | b'0'..=b'9' | b'A'..=b'Z' | b'a'..=b'z' => char::from(byte).to_string(),
      _ => format!("%{byte:02X}"),
    })
    .collect()
}

fn is_name(name: &str) -> bool {
  name.len() <= 40
    && !matches!(name, "help" | "yes")
    && name.starts_with(|c: char| c.is_ascii_lowercase())
    && name
      .chars()
      .all(|c| matches!(c, '-' | '0'..='9' | 'a'..='z'))
}

fn plain(value: &Value) -> String {
  value.as_str().map_or_else(|| value.to_string(), Into::into)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn requests() {
    #[track_caller]
    fn case(arguments: &[&str], name: &str, path: &str, query: &[(&str, &str)], body: Value) {
      let operations = Operations::load();

      let matches = operations
        .extend(Arguments::command())
        .try_get_matches_from(iter::once("lab").chain(arguments.iter().copied()))
        .unwrap();

      let (operation, matches) = operations.find(&matches).unwrap();

      assert_eq!(operation.name, name);
      assert_eq!(
        operation.request(matches),
        (
          path.into(),
          query
            .iter()
            .map(|&(field, value)| (field.into(), value.into()))
            .collect(),
          body.as_object().unwrap().clone(),
        ),
      );
    }

    case(&["schedules"], "schedule_list", "schedules", &[], json!({}));
    case(
      &["chats"],
      "chat_list",
      "conversations",
      &[("limit", "20")],
      json!({}),
    );
    case(
      &["chats", "--limit", "5"],
      "chat_list",
      "conversations",
      &[("limit", "5")],
      json!({}),
    );
    case(
      &["search", "foo", "bar"],
      "chat_search",
      "search",
      &[("q", "foo bar")],
      json!({}),
    );
    case(
      &["schedules", "pause", "12"],
      "schedule_pause",
      "schedules/12",
      &[],
      json!({ "enabled": false }),
    );
    case(
      &["schedules", "rename", "12", "13"],
      "schedule_rename",
      "schedules/12",
      &[],
      json!({ "title": "13" }),
    );
    case(
      &["memory", "forget", "--yes", "a/é"],
      "memory_forget",
      "memory/a%2F%C3%A9",
      &[],
      json!({}),
    );
    case(
      &["people", "limit", "foo@bar.test", "20.5"],
      "person_limit",
      "people/foo%40bar%2Etest",
      &[],
      json!({ "limit": 20.5 }),
    );
    case(
      &["projects", "restore", "3"],
      "project_restore",
      "trash/project/3/restore",
      &[],
      json!({}),
    );
    case(
      &["schedules", "delete", "--yes", "12"],
      "schedule_delete",
      "schedules/12",
      &[],
      json!({}),
    );
  }
}
