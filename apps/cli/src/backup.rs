use super::*;

#[derive(Clone, Debug, DeserializeFromStr, Eq, Ord, PartialEq, PartialOrd, SerializeDisplay)]
pub(crate) struct Backup {
  name: String,
  taken: Timestamp,
}

impl Backup {
  pub(crate) fn is_recent(&self) -> bool {
    Timestamp::now().duration_since(self.taken) < SignedDuration::from_hours(48)
  }

  pub(crate) fn time(&self) -> Time {
    Time(self.taken.to_zoned_datetime(TimeZone::system()))
  }
}

impl AsRef<str> for Backup {
  fn as_ref(&self) -> &str {
    &self.name
  }
}

impl Display for Backup {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&self.name, f)
  }
}

impl FromStr for Backup {
  type Err = BackupError;

  fn from_str(name: &str) -> Result<Self, Self::Err> {
    let (date, time) = name.split_once('T').ok_or(BackupError)?;

    let taken = format!("{date}T{}", time.replacen('-', ":", 2))
      .parse::<Timestamp>()
      .ok()
      .ok_or(BackupError)?;

    Ok(Self {
      name: name.into(),
      taken,
    })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_str() {
    let backup = "2026-01-02T03-04-05.678Z".parse::<Backup>().unwrap();

    assert_eq!(backup.to_string(), "2026-01-02T03-04-05.678Z");
    assert_eq!(backup.taken.to_string(), "2026-01-02T03:04:05.678Z");
    assert!(!backup.is_recent());
  }

  #[test]
  fn from_str_errors() {
    #[track_caller]
    fn case(name: &str) {
      assert_eq!(name.parse::<Backup>(), Err(BackupError));
    }

    case("foo");
    case("fooTbar");
    case("partial-foo");
  }
}
