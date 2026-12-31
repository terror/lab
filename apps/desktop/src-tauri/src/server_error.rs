use super::*;

#[derive(Clone, Debug, PartialEq, Snafu)]
pub(crate) enum ServerError {
  #[snafu(display("Enter an address such as lab.example.com"))]
  Incomplete,
  #[snafu(display("Lab needs an address that starts with https, unless it runs on this Mac"))]
  Insecure,
  #[snafu(display("There’s no Lab at {server}"))]
  Missing { server: Server },
  #[snafu(display("Couldn’t reach {server}. Check the address and your connection."))]
  Unreachable { server: Server },
}
