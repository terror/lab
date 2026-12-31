use super::*;

pub(crate) fn secret() -> Result<String> {
  let path = Utf8Path::new("/dev/urandom");

  let mut bytes = [0; 32];

  File::open(path)
    .and_then(|mut file| file.read_exact(&mut bytes))
    .context(filesystem_error::Io { path })?;

  Ok(bytes.map(|byte| format!("{byte:02x}")).concat())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn secrets_differ() {
    let secret = secret().unwrap();

    assert_eq!(secret.len(), 64);
    assert_ne!(secret, super::secret().unwrap());
  }
}
