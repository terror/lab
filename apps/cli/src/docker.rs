use super::*;

pub(crate) struct Docker;

impl Docker {
  const DENIED: &[u8] = b"permission denied";

  pub(crate) fn folder() -> Result<Utf8PathBuf> {
    let output = Command::new("docker")
      .args(["info", "--format", "{{.DockerRootDir}}"])
      .output()
      .context(error::DockerMissing)?;

    if output.status.success() {
      let folder = String::from_utf8(output.stdout).context(error::ServerDecode)?;

      return Ok(folder.trim_end().into());
    }

    ensure! {
      !output
        .stderr
        .to_ascii_lowercase()
        .windows(Self::DENIED.len())
        .any(|window| window == Self::DENIED),
      error::DockerDenied,
    }

    error::DockerStopped.fail()
  }
}
