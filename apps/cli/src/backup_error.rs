use super::*;

#[derive(Debug, PartialEq, Snafu)]
#[snafu(display("Run `./lab backups` to see their names"))]
pub(crate) struct BackupError;
