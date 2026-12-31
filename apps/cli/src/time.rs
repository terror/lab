use super::*;

pub(crate) struct Time(pub(crate) ZonedDateTime);

impl Display for Time {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    write!(f, "{}", self.0.strftime("%b %-d, %Y, %-I:%M %p"))
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    assert_eq!(
      Time("2026-01-02T15:04:05[UTC]".parse::<ZonedDateTime>().unwrap()).to_string(),
      "Jan 2, 2026, 3:04 PM",
    );
  }
}
