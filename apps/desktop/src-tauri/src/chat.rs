use super::*;

#[derive(Debug, Deserialize)]
pub(crate) struct Chat {
  pub(crate) tag: String,
  pub(crate) title: String,
}

impl Chat {
  const PREFIX: &str = "chat:";

  const WIDTH: usize = 40;

  pub(crate) fn id(&self) -> String {
    format!("{}{}", Self::PREFIX, self.tag)
  }

  pub(crate) fn label(&self) -> String {
    let title = if self.title.chars().count() > Self::WIDTH {
      let start = self.title.chars().take(Self::WIDTH - 1).collect::<String>();

      format!("{}…", start.trim_end())
    } else {
      self.title.clone()
    };

    title.replace('&', "&&")
  }

  pub(crate) fn tag_from_id(id: &str) -> Option<&str> {
    id.strip_prefix(Self::PREFIX)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn ids_round_trip() {
    let chat = Chat {
      tag: "foo".into(),
      title: "bar".into(),
    };

    assert_eq!(Chat::tag_from_id(&chat.id()), Some("foo"));
    assert_eq!(Chat::tag_from_id("foo"), None);
  }

  #[test]
  fn labels() {
    #[track_caller]
    fn case(title: &str, expected: &str) {
      assert_eq!(
        Chat {
          tag: "foo".into(),
          title: title.into(),
        }
        .label(),
        expected,
      );
    }

    case("foo & bar", "foo && bar");
    case(&"é".repeat(40), &"é".repeat(40));
    case(&"é".repeat(41), &format!("{}…", "é".repeat(39)));
    case(
      &format!("{} foo", "é".repeat(38)),
      &format!("{}…", "é".repeat(38)),
    );
  }
}
