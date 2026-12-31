use super::*;

pub(crate) struct Disk {
  free: u64,
}

impl Disk {
  const FULL: u64 = Self::GIGABYTE / 10;
  const GIGABYTE: u64 = 1_000_000_000;
  const LOW: u64 = 5 * Self::GIGABYTE;

  pub(crate) fn gigabytes(&self) -> u64 {
    self.free / Self::GIGABYTE
  }

  pub(crate) fn is_full(&self) -> bool {
    self.free < Self::FULL
  }

  pub(crate) fn is_low(&self) -> bool {
    self.free < Self::LOW
  }

  pub(crate) fn measure(installation: &Installation, docker: &Utf8Path) -> Result<Self> {
    let mut command = Command::new("df");

    command.arg("-Pk").arg(&installation.directory);

    if docker.exists() {
      command.arg(docker);
    }

    let mut report = command.read()?;

    if !docker.exists()
      && let Ok(inside) = installation
        .compose()
        .args(["exec", "-T", "lab", "df", "-Pk", "/data"])
        .stderr(Stdio::null())
        .output()
      && inside.status.success()
      && let Ok(inside) = String::from_utf8(inside.stdout)
    {
      report = format!("{report}\n{inside}");
    }

    Self::parse(&report).context(error::SpaceRead { report })
  }

  fn parse(report: &str) -> Option<Self> {
    report
      .lines()
      .filter_map(|line| line.split_whitespace().nth(3)?.parse::<u64>().ok())
      .min()
      .map(|kibibytes| Self {
        free: kibibytes * 1024,
      })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn parse() {
    #[track_caller]
    fn case(report: &str, expected: Option<u64>) {
      assert_eq!(Disk::parse(report).map(|disk| disk.free), expected);
    }

    case("", None);
    case(
      "\
Filesystem 1024-blocks Used Available Capacity Mounted on
foo 10 1 9 10% /
bar 10 8 2 80% /bar",
      Some(2048),
    );
  }
}
