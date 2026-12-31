use super::*;

pub(crate) struct Table<'a> {
  pub(crate) empty: &'a str,
  pub(crate) headings: &'static [&'static str],
  pub(crate) rows: Vec<Vec<String>>,
}

impl Display for Table<'_> {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let Self {
      empty,
      headings,
      rows,
    } = self;

    if rows.is_empty() {
      return write!(f, "{empty}");
    }

    let headings = headings.iter().map(ToString::to_string).collect();

    let rows = [&headings]
      .into_iter()
      .chain(rows)
      .filter(|row| !row.is_empty())
      .collect::<Vec<&Vec<String>>>();

    let width = |column: usize| {
      rows
        .iter()
        .filter_map(|row| row.get(column))
        .map(|cell| cell.width())
        .max()
        .unwrap_or_default()
    };

    for (i, row) in rows.iter().enumerate() {
      let mut line = String::new();

      for (column, cell) in row.iter().enumerate() {
        line.push_str(cell);
        line.push_str(&" ".repeat(width(column) - cell.width() + 2));
      }

      if i > 0 {
        writeln!(f)?;
      }

      write!(f, "{}", line.trim_end())?;
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[track_caller]
  fn case(headings: &'static [&'static str], rows: &[&[&str]], expected: &str) {
    assert_eq!(
      Table {
        empty: "foo",
        headings,
        rows: rows
          .iter()
          .map(|row| row.iter().copied().map(Into::into).collect())
          .collect(),
      }
      .to_string(),
      expected,
    );
  }

  #[test]
  fn display() {
    case(&["bar"], &[], "foo");
    case(&[], &[&["a", "b"], &["cde", "f"]], "a    b\ncde  f");
    case(
      &["bar", "baz", ""],
      &[&["日本", "", "bob"], &["a", "b", ""]],
      "bar   baz\n日本       bob\na     b",
    );
  }
}
