use super::*;

#[derive(Debug, PartialEq)]
pub(crate) enum Entry {
  Chat { id: String, label: String },
  Command(Command),
  Heading(&'static str),
  Separator,
}

impl Entry {
  pub(crate) fn list(running: &[Chat], waiting: &[Chat]) -> Vec<Self> {
    let mut entries = [("Needs you", waiting), ("Running", running)]
      .into_iter()
      .filter(|(_, chats)| !chats.is_empty())
      .flat_map(|(heading, chats)| {
        iter::once(Self::Heading(heading)).chain(chats.iter().map(|chat| Self::Chat {
          id: chat.id(),
          label: chat.label(),
        }))
      })
      .collect::<Vec<Self>>();

    if !entries.is_empty() {
      entries.push(Self::Separator);
    }

    entries.push(Self::Command(Command::Open));

    entries
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn list() {
    #[track_caller]
    fn case(running: &[&str], waiting: &[&str], expected: &[Entry]) {
      fn chats(tags: &[&str]) -> Vec<Chat> {
        tags
          .iter()
          .map(|&tag| Chat {
            tag: tag.into(),
            title: tag.into(),
          })
          .collect()
      }

      assert_eq!(Entry::list(&chats(running), &chats(waiting)), expected);
    }

    fn chat(tag: &str) -> Entry {
      Entry::Chat {
        id: format!("chat:{tag}"),
        label: tag.into(),
      }
    }

    case(&[], &[], &[Entry::Command(Command::Open)]);

    case(
      &["foo"],
      &[],
      &[
        Entry::Heading("Running"),
        chat("foo"),
        Entry::Separator,
        Entry::Command(Command::Open),
      ],
    );

    case(
      &["foo", "bar"],
      &["baz"],
      &[
        Entry::Heading("Needs you"),
        chat("baz"),
        Entry::Heading("Running"),
        chat("foo"),
        chat("bar"),
        Entry::Separator,
        Entry::Command(Command::Open),
      ],
    );
  }
}
