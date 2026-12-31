use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("`{text}` isn’t a version of Lab, such as 0.11.0"))]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) struct VersionError {
  pub(crate) text: String,
}
