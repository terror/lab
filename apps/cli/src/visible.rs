use super::*;

pub(crate) struct Visible<'a>(pub(crate) &'a str);

impl Display for Visible<'_> {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    for c in self.0.chars() {
      if c.is_control() && !matches!(c, '\n' | '\t') {
        write!(f, "{}", c.escape_unicode())?;
      } else {
        write!(f, "{c}")?;
      }
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn control_characters_are_escaped() {
    assert_eq!(
      Visible("foo\tbar\n\u{1b}\u{9b}\r👩\u{200d}🚀").to_string(),
      "foo\tbar\n\\u{1b}\\u{9b}\\u{d}👩\u{200d}🚀",
    );
  }
}
