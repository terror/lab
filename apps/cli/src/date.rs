use super::*;

pub(crate) struct Date(pub(crate) ZonedDateTime);

impl Display for Date {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    write!(f, "{}", self.0.strftime("%b %-d, %Y"))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    assert_eq!(
      Date("2026-01-02T03:04:05[UTC]".parse::<ZonedDateTime>().unwrap()).to_string(),
      "Jan 2, 2026",
    );
  }
}
