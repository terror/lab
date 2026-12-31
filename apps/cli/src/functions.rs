use super::*;

pub(crate) fn confirm() -> Result {
  print!("Type DELETE to go on: ")?;

  let mut answer = String::new();

  File::open("/dev/tty")
    .and_then(|terminal| BufReader::new(terminal).read_line(&mut answer))
    .context(error::DeleteAsk)?;

  ensure! {
    answer.trim_end() == "DELETE",
    error::DeleteCanceled,
  }

  Ok(())
}

pub(crate) fn random() -> Result<[u8; 32]> {
  let path = Utf8Path::new("/dev/urandom");

  let mut bytes = [0; 32];

  File::open(path)
    .and_then(|mut file| file.read_exact(&mut bytes))
    .context(filesystem_error::Io { path })?;

  Ok(bytes)
}

pub(crate) fn secret() -> Result<String> {
  Ok(random()?.map(|byte| format!("{byte:02x}")).concat())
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
