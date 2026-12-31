use super::*;

#[derive(Parser)]
pub(crate) struct Delete {
  #[arg(help = "Number of the chat, from `./lab chats`")]
  chat: Id,
}

impl Delete {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    Api::open(installation)?.delete(&format!("conversations/{}", self.chat))?;

    println!("Moved chat {} to the trash", self.chat)
  }
}
