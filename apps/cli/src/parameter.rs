use super::*;

#[derive(Deserialize)]
pub(crate) struct Parameter {
  about: String,
  pub(crate) field: String,
  kind: Kind,
  name: String,
  pub(crate) place: Place,
}

impl Parameter {
  pub(crate) fn argument(&self) -> clap::Arg {
    let argument = clap::Arg::new(self.name.clone())
      .help(self.about.clone())
      .required(true)
      .value_name(self.name.to_uppercase());

    match self.kind {
      Kind::Integer => argument.value_parser(clap::value_parser!(Id)),
      Kind::String => argument.value_parser(clap::builder::NonEmptyStringValueParser::new()),
    }
  }

  pub(crate) fn value(&self, matches: &ArgMatches) -> Option<Value> {
    match self.kind {
      Kind::Integer => matches.get_one::<Id>(&self.name).map(|id| json!(id)),
      Kind::String => matches
        .get_one::<String>(&self.name)
        .map(|text| json!(text)),
    }
  }
}
