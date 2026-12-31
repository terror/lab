use super::*;

pub(crate) struct Pair(String);

impl Pair {
  pub(crate) fn challenge(&self) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(&self.0))
  }

  pub(crate) fn new() -> Result<Self> {
    Ok(Self(BASE64_URL_SAFE_NO_PAD.encode(random()?)))
  }

  pub(crate) fn verifier(&self) -> &str {
    &self.0
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn challenge() {
    assert_eq!(
      Pair("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk".into()).challenge(),
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  }
}
