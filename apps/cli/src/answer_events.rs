use super::*;

pub(crate) struct AnswerEvents<R> {
  lines: Lines<BufReader<R>>,
}

impl<R: Read> AnswerEvents<R> {
  pub(crate) fn new(reader: R) -> Self {
    Self {
      lines: BufReader::new(reader).lines(),
    }
  }
}

impl<R: Read> Iterator for AnswerEvents<R> {
  type Item = AnswerEvent;

  fn next(&mut self) -> Option<Self::Item> {
    loop {
      let line = self.lines.next()?.ok()?;

      if let Some(data) = line.strip_prefix("data: ")
        && let Ok(event) = serde_json::from_str(data)
      {
        return Some(event);
      }
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn next() {
    assert_eq!(
      AnswerEvents::new(
        "\
event: answer
data: {\"kind\":\"text\",\"text\":\"foo\\nbar\"}

: ping

retry: 1000

event: answer
data: {\"kind\":\"done\"}

"
        .as_bytes()
      )
      .collect::<Vec<AnswerEvent>>(),
      [
        AnswerEvent::Text {
          text: "foo\nbar".into()
        },
        AnswerEvent::Done,
      ],
    );
  }
}
