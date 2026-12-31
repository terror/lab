use super::*;

#[derive(Deserialize)]
pub(crate) struct Operation {
  about: String,
  asks: Option<String>,
  pub(crate) command: Vec<String>,
  method: String,
  parameters: Vec<Parameter>,
  path: String,
  set: Map<String, Value>,
}

impl Operation {
  pub(crate) fn command(&self, command: clap::Command) -> clap::Command {
    let command = command
      .about(self.about.clone())
      .args_conflicts_with_subcommands(true)
      .args(self.parameters.iter().map(Parameter::argument))
      .arg(
        clap::Arg::new("json")
          .action(clap::ArgAction::SetTrue)
          .help("Print JSON instead, for scripts")
          .long("json"),
      );

    if self.asks.is_some() {
      command.arg(
        clap::Arg::new("yes")
          .action(clap::ArgAction::SetTrue)
          .help("Don’t ask first")
          .long("yes"),
      )
    } else {
      command
    }
  }

  fn confirm(&self, matches: &ArgMatches) -> Result {
    let Some(question) = &self.asks else {
      return Ok(());
    };

    if matches.get_flag("yes") {
      return Ok(());
    }

    ensure! { io::stdin().is_terminal(), error::Unconfirmed { question } }

    print!("{question} [y/N] ")?;

    let mut answer = String::new();

    io::stdin().read_line(&mut answer).context(error::Stdin)?;

    ensure! { answer.trim().eq_ignore_ascii_case("y"), error::Unconfirmed { question } }

    Ok(())
  }

  pub(crate) fn run(&self, api: &Api, matches: &ArgMatches) -> Result {
    self.confirm(matches)?;

    let json = matches.get_flag("json");

    let mut body = self.set.clone();
    let mut path = self.path.clone();
    let mut query = Vec::new();

    for parameter in &self.parameters {
      let Some(value) = matches.get_one::<String>(&parameter.name) else {
        continue;
      };

      match parameter.place {
        Place::Body => {
          body.insert(parameter.field.clone(), parameter.kind.value(value));
        }
        Place::Path => path = path.replace(&format!("{{{}}}", parameter.field), value),
        Place::Query => query.push((parameter.field.as_str(), value.as_str())),
      }
    }

    println!("{}", api.call(&self.method, &path, &query, &body, json)?.trim_end())
  }
}

#[derive(Deserialize)]
struct Parameter {
  about: String,
  choices: Vec<String>,
  default: Option<Value>,
  field: String,
  name: String,
  option: bool,
  place: Place,
  #[serde(rename = "type")]
  kind: Kind,
}

impl Parameter {
  fn argument(&self) -> clap::Arg {
    let help = match &self.default {
      Some(default) => format!("{} [default: {default}]", self.about),
      None => self.about.clone(),
    };

    let argument = clap::Arg::new(self.name.clone())
      .help(help.trim().to_owned())
      .required(!self.option)
      .value_name(self.name.to_uppercase());

    let argument = if self.choices.is_empty() {
      match self.kind {
        Kind::Integer => argument.value_parser(whole),
        _ => argument,
      }
    } else {
      argument.value_parser(clap::builder::PossibleValuesParser::new(self.choices.clone()))
    };

    if self.option {
      argument.long(self.name.clone())
    } else {
      argument
    }
  }
}

fn whole(text: &str) -> Result<String, &'static str> {
  text.parse::<u64>().map(|_| text.into()).map_err(|_| "Lists show the number of each one")
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
  Boolean,
  Integer,
  String,
}

impl Kind {
  fn value(&self, text: &str) -> Value {
    match self {
      Self::String => text.into(),
      Self::Boolean | Self::Integer => serde_json::from_str(text).unwrap_or_else(|_| text.into()),
    }
  }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Place {
  Body,
  Path,
  Query,
}
