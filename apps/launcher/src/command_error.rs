use super::*;

#[derive(Debug, Snafu)]
#[snafu(context(suffix(false)), visibility(pub(crate)))]
pub(crate) enum CommandError {
  #[snafu(display("`{command}` printed something that isn’t text"))]
  Decode {
    command: String,
    source: FromUtf8Error,
  },
  #[snafu(display("Could not run `{command}`"))]
  Spawn { command: String, source: io::Error },
  #[snafu(display("`{command}` failed: {status}"))]
  Status { command: String, status: ExitStatus },
}
