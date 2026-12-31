use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("Run `./lab models` to see their names"))]
pub(crate) struct ModelKeyError;
