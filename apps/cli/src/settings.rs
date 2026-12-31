use super::*;

pub(crate) struct Settings {
  lines: Vec<String>,
  path: Utf8PathBuf,
}

impl Settings {
  const PROFILES: &str = "COMPOSE_PROFILES";
  const VERSION: &str = "LAB_VERSION";

  pub(crate) fn get(&self, name: &str) -> Option<&str> {
    self
      .lines
      .iter()
      .rev()
      .find_map(|line| value(line, name))
      .filter(|value| !value.is_empty())
  }

  pub(crate) fn is_admin(&self, email: &str) -> bool {
    self
      .get("LAB_ADMIN_EMAIL")
      .is_some_and(|admin| admin.eq_ignore_ascii_case(email))
  }

  pub(crate) fn load(path: Utf8PathBuf) -> Result<Self> {
    let lines = filesystem::read_to_string(&path)?
      .lines()
      .map(Into::into)
      .collect();

    Ok(Self { lines, path })
  }

  pub(crate) fn names(&self) -> impl Iterator<Item = &str> {
    self
      .lines
      .iter()
      .filter(|line| !line.starts_with('#'))
      .filter_map(|line| line.split_once('='))
      .map(|(name, _value)| name)
  }

  pub(crate) fn origin(&self) -> Result<&str> {
    self.require("LAB_ORIGIN")
  }

  pub(crate) fn profiles(&self) -> Vec<Profile> {
    self
      .get(Self::PROFILES)
      .unwrap_or_default()
      .split(',')
      .filter_map(|name| name.parse().ok())
      .collect()
  }

  pub(crate) fn remove(&mut self, name: &str) {
    self.lines.retain(|line| value(line, name).is_none());
  }

  fn require(&self, name: &'static str) -> Result<&str> {
    self.get(name).context(error::SettingMissing {
      name,
      path: &self.path,
    })
  }

  pub(crate) fn save(&self) -> Result {
    let new = self.path.with_extension("new");

    let contents = self
      .lines
      .iter()
      .flat_map(|line| [line.as_str(), "\n"])
      .collect::<String>();

    filesystem::write_private(&new, &contents)?;

    Ok(filesystem::rename(&new, &self.path)?)
  }

  pub(crate) fn set(&mut self, name: &str, value: &str) {
    self.remove(name);
    self.lines.push(format!("{name}={value}"));
  }

  pub(crate) fn set_version(&mut self, version: &Version) {
    self.set(Self::VERSION, version.as_ref());
  }

  pub(crate) fn turn(&mut self, profile: Profile, toggle: Toggle) {
    let others = self
      .get(Self::PROFILES)
      .unwrap_or_default()
      .split(',')
      .filter(|name| !name.is_empty() && *name != profile.name());

    let profiles = match toggle {
      Toggle::Off => others.collect::<Vec<&str>>(),
      Toggle::On => others.chain([profile.name()]).collect::<Vec<&str>>(),
    }
    .join(",");

    self.set(Self::PROFILES, &profiles);
  }

  pub(crate) fn version(&self) -> Result<Version> {
    Ok(self.require(Self::VERSION)?.parse()?)
  }
}

fn value<'a>(line: &'a str, name: &str) -> Option<&'a str> {
  line.strip_prefix(name)?.strip_prefix('=')
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn get() {
    #[track_caller]
    fn case(lines: &[&str], expected: Option<&str>) {
      assert_eq!(settings(lines).get("FOO"), expected);
    }

    case(&[], None);
    case(&["FOO="], None);
    case(&["FOO_BAR=baz"], None);
    case(&["#FOO=bar"], None);
    case(&["FOO=bar=baz"], Some("bar=baz"));
    case(&["FOO=bar", "FOO=baz"], Some("baz"));
  }

  #[test]
  fn names_skip_comments() {
    assert_eq!(
      settings(&["# FOO=bar", "", "BAR=baz"])
        .names()
        .collect::<Vec<&str>>(),
      ["BAR"],
    );
  }

  #[test]
  fn profiles() {
    #[track_caller]
    fn case(lines: &[&str], expected: &[Profile]) {
      assert_eq!(settings(lines).profiles(), expected);
    }

    case(&[], &[]);
    case(&["COMPOSE_PROFILES="], &[]);
    case(
      &["COMPOSE_PROFILES=speech,foo,searxng"],
      &[Profile::Speech, Profile::Searxng],
    );
  }

  #[test]
  fn set_keeps_other_lines() {
    let mut settings = settings(&["# foo", "FOO=bar", "BAR=baz"]);

    settings.set("FOO", "bob");

    assert_eq!(settings.lines, ["# foo", "BAR=baz", "FOO=bob"]);
  }

  fn settings(lines: &[&str]) -> Settings {
    Settings {
      lines: lines.iter().copied().map(Into::into).collect(),
      path: ".env".into(),
    }
  }

  #[test]
  fn turn() {
    #[track_caller]
    fn case(before: &str, toggle: Toggle, expected: &str) {
      let mut settings = settings(&[&format!("COMPOSE_PROFILES={before}")]);

      settings.turn(Profile::Searxng, toggle);

      assert_eq!(settings.lines, [format!("COMPOSE_PROFILES={expected}")]);
    }

    case("", Toggle::On, "searxng");
    case("foo,searxng", Toggle::On, "foo,searxng");
    case("foo,searxng,bar", Toggle::Off, "foo,bar");
    case("searxng", Toggle::Off, "");
  }
}
