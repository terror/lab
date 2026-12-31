use super::*;

#[derive(Deserialize)]
pub(crate) struct Operation {
  about: String,
  asks: Option<String>,
  pub(crate) command: Vec<String>,
  method: String,
  name: String,
  parameters: Vec<Parameter>,
  path: String,
  set: Map<String, Value>,
}

impl Operation {
  pub(crate) fn describe(&self, command: clap::Command) -> clap::Command {
    let command = command
      .about(self.about.clone())
      .args_conflicts_with_subcommands(true)
      .args(self.parameters.iter().map(Parameter::argument));

    if self.asks.is_none() {
      return command;
    }

    command.arg(
      clap::Arg::new("yes")
        .action(clap::ArgAction::SetTrue)
        .help("Delete without asking")
        .long("yes"),
    )
  }

  fn request(&self, matches: &ArgMatches) -> (String, Map<String, Value>) {
    let mut body = self.set.clone();
    let mut path = self.path.clone();

    for parameter in &self.parameters {
      let Some(value) = parameter.value(matches) else {
        continue;
      };

      match parameter.place {
        Place::Body => {
          body.insert(parameter.field.clone(), value);
        }
        Place::Path => {
          path = path.replace(&format!("{{{}}}", parameter.field), &value.to_string());
        }
      }
    }

    (path, body)
  }

  pub(crate) fn run(&self, lab: &Lab, matches: &ArgMatches) -> Result {
    if let Some(warning) = &self.asks
      && !matches.get_flag("yes")
    {
      println!("{warning}")?;
      confirm()?;
    }

    let (path, body) = self.request(matches);

    println!(
      "{}",
      lab
        .api()?
        .command(&self.name, &self.method, &path, &Value::Object(body))?
    )
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn requests() {
    #[track_caller]
    fn case(arguments: &[&str], name: &str, path: &str, body: Value) {
      let operations = Operations::load();

      let matches = operations
        .extend(Arguments::command())
        .try_get_matches_from(iter::once("lab").chain(arguments.iter().copied()))
        .unwrap();

      let (operation, matches) = operations.find(&matches).unwrap();

      assert_eq!(operation.name, name);
      assert_eq!(
        operation.request(matches),
        (path.into(), body.as_object().unwrap().clone()),
      );
    }

    case(&["schedules"], "schedule_list", "schedules", json!({}));
    case(
      &["schedules", "pause", "12"],
      "schedule_pause",
      "schedules/12",
      json!({ "enabled": false }),
    );
    case(
      &["schedules", "rename", "12", "13"],
      "schedule_rename",
      "schedules/12",
      json!({ "title": "13" }),
    );
    case(
      &["schedules", "delete", "--yes", "12"],
      "schedule_delete",
      "schedules/12",
      json!({}),
    );
  }
}
