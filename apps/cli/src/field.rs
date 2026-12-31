use super::*;

#[derive(Deserialize)]
pub(crate) struct Field {
  pub(crate) id: String,
  label: String,
  #[serde(default)]
  optional: bool,
  placeholder: Option<String>,
  secret: bool,
  value: Option<String>,
}

impl Field {
  pub(crate) fn ask(&self) -> Result<Option<String>> {
    eprint!("{}: ", self.prompt());

    let answer = if self.secret && io::stdin().is_terminal() {
      rpassword::read_password().context(error::Stdin)?
    } else {
      let mut answer = String::new();
      io::stdin().read_line(&mut answer).context(error::Stdin)?;
      answer
    };

    let answer = answer.trim();

    if answer.is_empty() {
      Ok(self.value.clone())
    } else {
      Ok(Some(answer.into()))
    }
  }

  fn prompt(&self) -> String {
    let Self {
      id: _,
      label,
      optional,
      placeholder,
      secret: _,
      value,
    } = self;

    if *optional {
      format!("{label} (optional)")
    } else if let Some(value) = value {
      format!("{label} (Enter for {value})")
    } else if let Some(placeholder) = placeholder {
      format!("{label} ({placeholder})")
    } else {
      label.into()
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn prompt() {
    #[track_caller]
    fn case(field: Value, expected: &str) {
      assert_eq!(
        serde_json::from_value::<Field>(field).unwrap().prompt(),
        expected,
      );
    }

    case(json!({"id": "foo", "label": "Bar", "secret": true}), "Bar");
    case(
      json!({"id": "foo", "label": "Bar", "optional": true, "secret": true}),
      "Bar (optional)",
    );
    case(
      json!({"id": "foo", "label": "Bar", "placeholder": "baz", "secret": false}),
      "Bar (baz)",
    );
    case(
      json!({
        "id": "foo",
        "label": "Bar",
        "placeholder": "baz",
        "secret": false,
        "value": "bob",
      }),
      "Bar (Enter for bob)",
    );
  }
}
