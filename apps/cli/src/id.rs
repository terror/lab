use super::*;

#[derive(Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(transparent)]
pub(crate) struct Id(u64);

impl Display for Id {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl FromStr for Id {
  type Err = IdError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    match text.parse::<u64>() {
      Err(_) | Ok(0) => Err(IdError),
      Ok(id) => Ok(Self(id)),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(text: &str, expected: Result<Id, IdError>) {
      assert_eq!(text.parse::<Id>(), expected);
    }

    case("", Err(IdError));
    case("-1", Err(IdError));
    case("0", Err(IdError));
    case("12", Ok(Id(12)));
    case("foo", Err(IdError));
  }
}
