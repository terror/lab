use super::*;

#[derive(Deserialize)]
pub(crate) struct Entry {
  #[serde(default)]
  data: Value,
  pub(crate) id: u64,
  kind: String,
  #[serde(default)]
  model: Option<Vec<Value>>,
}

impl Entry {
  const MESSAGE: &str = "lab.message";

  fn answer(&self) -> Option<String> {
    let answer = self
      .model
      .iter()
      .flatten()
      .filter(|message| message["role"] == "assistant")
      .map(|message| text(&message["content"]))
      .collect::<String>();

    let answer = answer.trim();

    (!answer.is_empty()).then(|| format!("Lab: {answer}"))
  }

  pub(crate) fn line(&self) -> Option<String> {
    if self.kind != Self::MESSAGE {
      return self.answer();
    }

    Some(format!(
      "{}: {}",
      self.data["author"]["name"].as_str().unwrap_or("You"),
      self.data["text"].as_str().unwrap_or_default(),
    ))
  }
}

fn text(content: &Value) -> String {
  if let Some(text) = content.as_str() {
    return text.into();
  }

  content
    .as_array()
    .into_iter()
    .flatten()
    .filter(|part| part["type"] == "text")
    .filter_map(|part| part["text"].as_str())
    .collect()
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn line() {
    #[track_caller]
    fn case(entry: Value, expected: Option<&str>) {
      assert_eq!(
        serde_json::from_value::<Entry>(entry)
          .unwrap()
          .line()
          .as_deref(),
        expected,
      );
    }

    case(json!({"id": 1, "kind": "foo"}), None);
    case(
      json!({"data": {"text": "foo"}, "id": 1, "kind": "lab.message"}),
      Some("You: foo"),
    );
    case(
      json!({
        "data": {"author": {"name": "bar"}, "text": "foo"},
        "id": 1,
        "kind": "lab.message",
      }),
      Some("bar: foo"),
    );
    case(
      json!({
        "id": 1,
        "kind": "foo",
        "model": [
          {"content": "bar", "role": "toolResult"},
          {
            "content": [{"text": "baz", "type": "text"}, {"type": "toolCall"}],
            "role": "assistant",
          },
        ],
      }),
      Some("Lab: baz"),
    );
  }
}
