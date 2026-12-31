use super::*;

#[derive(Debug, PartialEq, Snafu)]
pub(crate) enum OriginError {
  #[snafu(display("Pass the whole address, such as https://lab.example.com"))]
  Incomplete,
  #[snafu(display(
    "Lab needs an address that starts with https, except on this computer. See https://github.com/terror/lab/blob/master/docs/running/address.md"
  ))]
  Insecure,
  #[snafu(display("Pass only the start of the address, such as https://lab.example.com"))]
  Path,
}
