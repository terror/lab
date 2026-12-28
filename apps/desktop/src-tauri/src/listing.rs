use super::*;

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Listing {
  pub(crate) lines: Vec<String>,
  pub(crate) more: bool,
}

impl Listing {
  pub(crate) const TIME: Duration = Duration::from_secs(30);

  pub(crate) fn new(
    groups: impl IntoIterator<Item = Vec<String>>,
    limit: usize,
    time: Duration,
  ) -> Self {
    let deadline = Instant::now() + time;

    let mut lines = Vec::new();

    for group in groups {
      lines.extend(group);

      if lines.len() > limit || Instant::now() >= deadline {
        lines.truncate(limit);

        return Self { lines, more: true };
      }
    }

    Self { lines, more: false }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn stops_when_time_is_up() {
    assert_eq!(
      Listing::new(iter::repeat_with(Vec::new), 1, Duration::ZERO),
      Listing {
        lines: Vec::new(),
        more: true,
      },
    );
  }
}
