use super::*;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(transparent)]
pub(crate) struct Dollars(f64);

impl Add for Dollars {
  type Output = Self;

  fn add(self, other: Self) -> Self {
    Self(self.0 + other.0)
  }
}

impl Display for Dollars {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let amount = format!("{:.2}", self.0);

    let (dollars, cents) = amount.split_once('.').unwrap();

    write!(f, "${}.{cents}", Grouped(dollars))
  }
}

impl FromStr for Dollars {
  type Err = DollarsError;

  fn from_str(text: &str) -> Result<Self, Self::Err> {
    text
      .parse::<f64>()
      .ok()
      .filter(|dollars| dollars.is_finite() && *dollars >= 0.0)
      .map(Self)
      .ok_or(DollarsError)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    #[track_caller]
    fn case(dollars: f64, expected: &str) {
      assert_eq!(Dollars(dollars).to_string(), expected);
    }

    case(0.0, "$0.00");
    case(0.126, "$0.13");
    case(1234.5, "$1,234.50");
  }

  #[test]
  fn from_str() {
    #[track_caller]
    fn case(text: &str, expected: Result<Dollars, DollarsError>) {
      assert_eq!(text.parse::<Dollars>(), expected);
    }

    case("-1", Err(DollarsError));
    case("20.5", Ok(Dollars(20.5)));
    case("NaN", Err(DollarsError));
    case("foo", Err(DollarsError));
  }
}
