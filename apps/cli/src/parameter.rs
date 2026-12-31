use super::*;

#[derive(Deserialize)]
pub(crate) struct Parameter {
  pub(crate) about: String,
  pub(crate) default: Option<u32>,
  pub(crate) field: String,
  kind: Kind,
  pub(crate) name: String,
  pub(crate) place: Place,
}

impl Parameter {
  pub(crate) fn argument(&self) -> clap::Arg {
    let argument = clap::Arg::new(self.name.clone()).help(self.about.clone());

    if let Some(default) = self.default {
      return argument
        .default_value(default.to_string())
        .long(self.name.clone())
        .value_name("COUNT")
        .value_parser(clap::value_parser!(u32));
    }

    let argument = argument.required(true).value_name(self.name.to_uppercase());

    if self.takes_words() {
      return argument.num_args(1..);
    }

    match self.kind {
      Kind::Integer => argument.value_parser(clap::value_parser!(Id)),
      Kind::Number => argument.value_parser(clap::value_parser!(Dollars)),
      Kind::String => argument.value_parser(clap::builder::NonEmptyStringValueParser::new()),
    }
  }

  pub(crate) fn takes_words(&self) -> bool {
    self.default.is_none() && self.place == Place::Query && matches!(self.kind, Kind::String)
  }

  pub(crate) fn value(&self, matches: &ArgMatches) -> Option<Value> {
    if self.default.is_some() {
      return matches.get_one::<u32>(&self.name).map(|count| json!(count));
    }

    match self.kind {
      Kind::Integer => matches.get_one::<Id>(&self.name).map(|id| json!(id)),
      Kind::Number => matches
        .get_one::<Dollars>(&self.name)
        .map(|amount| json!(amount)),
      Kind::String => matches
        .get_many::<String>(&self.name)
        .map(|words| json!(words.map(String::as_str).collect::<Vec<&str>>().join(" "))),
    }
  }
}
