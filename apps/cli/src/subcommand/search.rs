use super::*;

#[derive(Parser)]
pub(crate) struct Search {
  #[arg(help = "Words to look for", required = true)]
  words: Vec<String>,
}

impl Search {
  pub(crate) fn run(self, lab: Lab) -> Result {
    #[derive(Deserialize)]
    struct Found {
      chats: Vec<ChatMatch>,
    }

    let found = lab
      .api()?
      .get::<Found>("search", &[("q", &self.words.join(" "))])?;

    println!(
      "{}",
      Table {
        empty: "No chats match",
        headings: &["Chat", "Title", "Match"],
        rows: found
          .chats
          .into_iter()
          .map(|chat| {
            vec![
              chat.id.to_string(),
              chat.title.as_deref().unwrap_or(Chat::UNTITLED).into(),
              chat.excerpt(),
            ]
          })
          .collect(),
      },
    )
  }
}
