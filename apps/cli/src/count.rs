use super::*;

#[derive(Debug)]
pub(crate) struct Count {
  count: usize,
  noun: &'static str,
}

impl Count {
  pub(crate) fn new(count: usize, noun: &'static str) -> Self {
    Self { count, noun }
  }
}

impl Display for Count {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let Self { count, noun } = self;

    write!(f, "{count} {noun}")?;

    if *count != 1 {
      write!(f, "s")?;
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    assert_eq!(Count::new(1, "foo").to_string(), "1 foo");
    assert_eq!(Count::new(2, "foo").to_string(), "2 foos");
  }
}
