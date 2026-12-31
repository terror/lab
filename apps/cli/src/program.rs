use super::*;

pub(crate) struct Program;

impl Display for Program {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    if Installation::exists() {
      write!(f, "./lab")
    } else {
      write!(f, "lab")
    }
  }
}
