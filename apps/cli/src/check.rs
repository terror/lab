use super::*;

pub(crate) struct Check(pub(crate) Result<String>);

impl Check {
  pub(crate) fn failed(&self) -> bool {
    self.0.is_err()
  }
}

impl Display for Check {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    match &self.0 {
      Err(err) => {
        write!(f, "problem  {err}")?;

        for cause in err.iter_chain().skip(1) {
          write!(f, "\n         {cause}")?;
        }

        Ok(())
      }
      Ok(message) => write!(f, "ok       {message}"),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    #[track_caller]
    fn case(check: Result<String>, expected: &str) {
      assert_eq!(Check(check).to_string(), expected);
    }

    case(Ok("foo".into()), "ok       foo");
    case(
      error::NotRunning.fail(),
      "problem  Lab is not running. Start it with `./lab start`.",
    );
    case(
      Err(error::Stdin.into_error(io::Error::other("foo"))),
      "problem  Could not read what you typed\n         foo",
    );
  }
}
