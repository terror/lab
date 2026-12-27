use super::*;

#[derive(Clone, Debug, DeserializeFromStr, PartialEq, SerializeDisplay)]
pub(crate) struct Base64(pub(crate) Vec<u8>);

impl Display for Base64 {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    Display::fmt(&Base64Display::new(&self.0, &BASE64_STANDARD), f)
  }
}

impl FromStr for Base64 {
  type Err = DecodeError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    BASE64_STANDARD.decode(s).map(Self)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn round_trip() {
    let foo = Base64(b"foo\xff".into());

    assert_eq!(foo.to_string(), "Zm9v/w==");
    assert_eq!("Zm9v/w==".parse::<Base64>().unwrap(), foo);
  }
}
