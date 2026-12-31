use super::*;

#[derive(Parser)]
pub(crate) struct Read {
  #[arg(help = "Number of the chat, from `./lab chats`")]
  chat: Id,
}

impl Read {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    let path = format!("conversations/{}/entries", self.chat);

    let mut first = 1;

    loop {
      let EntryPage { items, next } = api.get(
        &path,
        &[
          ("limit", "100"),
          ("minEntryId", &first.to_string()),
          ("order", "ascending"),
        ],
      )?;

      for line in items.iter().filter_map(Entry::line) {
        println!("{line}\n")?;
      }

      let (Some(_), Some(last)) = (next, items.last()) else {
        return println!("{}", installation.chat_address(self.chat)?);
      };

      first = last.id + 1;
    }
  }
}
