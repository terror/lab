use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("Lists show the number of each one"))]
pub(crate) struct IdError;
