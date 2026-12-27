use super::*;

#[derive(Debug)]
pub(crate) struct DisplayPath(Utf8PathBuf);

impl Display for DisplayPath {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.0, f)
  }
}

impl<T: AsRef<str>> From<T> for DisplayPath {
  fn from(path: T) -> Self {
    Self(path.as_ref().into())
  }
}
