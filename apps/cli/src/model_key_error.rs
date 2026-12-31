use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("Run `{Program} models` to see their names"))]
pub(crate) struct ModelKeyError;
