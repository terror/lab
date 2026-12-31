use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("Enter an amount in dollars, such as 20"))]
pub(crate) struct DollarsError;
