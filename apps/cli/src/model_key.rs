use super::*;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct ModelKey {
  pub(crate) id: String,
  pub(crate) provider: String,
}

impl Display for ModelKey {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    write!(f, "{}/{}", self.provider, self.id)
  }
}

impl FromStr for ModelKey {
  type Err = ModelKeyError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    let (provider, id) = text.split_once('/').ok_or(ModelKeyError)?;

    Ok(Self {
      id: id.into(),
      provider: provider.into(),
    })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    let key = "foo/bar/baz".parse::<ModelKey>().unwrap();

    assert_eq!(
      key,
      ModelKey {
        id: "bar/baz".into(),
        provider: "foo".into(),
      },
    );
    assert_eq!(key.to_string(), "foo/bar/baz");
    assert_eq!("foo".parse::<ModelKey>(), Err(ModelKeyError));
  }
}
