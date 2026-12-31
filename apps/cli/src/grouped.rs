use super::*;

pub(crate) struct Grouped<T>(pub(crate) T);

impl<T: Display> Display for Grouped<T> {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    let digits = self.0.to_string();

    for (i, digit) in digits.chars().enumerate() {
      if i > 0 && (digits.len() - i).is_multiple_of(3) {
        write!(f, ",")?;
      }

      write!(f, "{digit}")?;
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    #[track_caller]
    fn case(number: u64, expected: &str) {
      assert_eq!(Grouped(number).to_string(), expected);
    }

    case(0, "0");
    case(123, "123");
    case(1234, "1,234");
    case(1_234_567, "1,234,567");
  }
}
