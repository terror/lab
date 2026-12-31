use super::*;

pub(crate) fn run(installation: Installation) -> Result {
  installation.check()?;

  let output = installation
    .inside()
    .arg("backup")
    .stdout(Stdio::inherit())
    .output()
    .context(error::ServerRead)?;

  if !output.status.success() {
    return Err(Error::server(output.stderr));
  }

  Ok(())
}
