use super::*;

const SECRET: &str = "SEARXNG_SECRET";

pub(crate) fn run(toggle: Toggle, mut installation: Installation) -> Result {
  match toggle {
    Toggle::Off => installation.disconnect(Profile::Searxng),
    Toggle::On => {
      let secret = secret()?;

      installation.add(Profile::Searxng, "SearXNG", |settings| {
        if settings.get(SECRET).is_none() {
          settings.set(SECRET, &secret);
        }
      })?;

      installation.connect(Profile::Searxng, "http://searxng:8080")
    }
  }
}
