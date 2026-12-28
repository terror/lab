use super::*;

pub(crate) struct LineMatch<'a> {
  pub(crate) index: usize,
  pub(crate) line: &'a str,
  pub(crate) path: &'a Utf8Path,
}

impl LineMatch<'_> {
  const LENGTH: usize = 300;
}

impl Display for LineMatch<'_> {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    write!(
      f,
      "{}:{}: {:.length$}",
      self.path,
      self.index + 1,
      self.line,
      length = Self::LENGTH,
    )
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn long_lines_are_cut() {
    assert_eq!(
      LineMatch {
        index: 0,
        line: &"é".repeat(LineMatch::LENGTH + 1),
        path: "foo".into(),
      }
      .to_string(),
      format!("foo:1: {}", "é".repeat(LineMatch::LENGTH)),
    );
  }
}
