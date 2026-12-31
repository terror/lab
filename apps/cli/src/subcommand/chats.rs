use super::*;

mod delete;
mod read;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Move a chat to the trash")]
  Delete(delete::Delete),
  #[command(about = "Read a chat")]
  Read(read::Read),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct Chats {
  #[command(subcommand)]
  command: Option<Command>,
  #[arg(
    default_value_t = 20,
    help = "Show <COUNT> chats",
    long,
    value_name = "COUNT"
  )]
  limit: u32,
}

impl Chats {
  fn list(&self, installation: &Installation) -> Result {
    #[derive(Deserialize)]
    struct Listing {
      conversations: Vec<Chat>,
    }

    let listing = Api::open(installation)?
      .get::<Listing>("conversations", &[("limit", &self.limit.to_string())])?;

    println!(
      "{}",
      Table {
        empty: "No chats yet",
        headings: &["Chat", "Title", ""],
        rows: listing
          .conversations
          .into_iter()
          .map(|chat| {
            vec![
              chat.id.to_string(),
              chat.title.as_deref().unwrap_or(Chat::UNTITLED).into(),
              chat.state().into(),
            ]
          })
          .collect(),
      },
    )
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    match self.command {
      None => self.list(&installation),
      Some(Command::Delete(delete)) => delete.run(&installation),
      Some(Command::Read(read)) => read.run(&installation),
    }
  }
}
