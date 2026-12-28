use super::*;

pub(crate) struct Visible<'a>(pub(crate) &'a str);

impl Visible<'_> {
  fn hidden(c: char) -> bool {
    matches!(
      c,
      '\u{ad}'
        | '\u{61c}'
        | '\u{180e}'
        | '\u{200b}'..='\u{200f}'
        | '\u{2028}'..='\u{202e}'
        | '\u{2060}'..='\u{206f}'
        | '\u{feff}'
        | '\u{e0000}'..='\u{e007f}'
    ) || c.is_control() && !matches!(c, '\n' | '\r' | '\t')
  }
}

impl Display for Visible<'_> {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    for c in self.0.chars() {
      if Self::hidden(c) {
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
  fn hidden_characters_are_escaped() {
    assert_eq!(
      Visible("foo\tbar\n\u{202e}é\u{1b}").to_string(),
      "foo\tbar\n\\u{202e}é\\u{1b}",
    );
  }
}
