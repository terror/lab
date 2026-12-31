use super::*;

#[derive(Parser)]
pub(crate) struct Ask {
  #[arg(help = "Carry on in <CHAT> instead of starting a new one", long)]
  chat: Option<Id>,
  #[arg(
    help = "What to ask. End with `-` to add what you pipe in",
    required = true
  )]
  message: Vec<String>,
  #[arg(help = "Answer with <MODEL>", long)]
  model: Option<ModelKey>,
}

impl Ask {
  fn content(&self) -> Result<String> {
    let Some((last, words)) = self.message.split_last() else {
      return Ok(String::new());
    };

    if last != "-" {
      return Ok(self.message.join(" "));
    }

    let mut input = String::new();

    io::stdin()
      .read_to_string(&mut input)
      .context(error::Stdin)?;

    if words.is_empty() {
      return Ok(input);
    }

    Ok(format!("{}\n\n{input}", words.join(" ")))
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    let content = self.content()?;

    let api = Api::open(&installation)?;

    let (chat, after) = self.send(&api, &content)?;

    let address = installation.chat_address(chat)?;

    for event in api.answer(chat, after)? {
      match event {
        AnswerEvent::Asking => return error::AnswerAsking { address }.fail(),
        AnswerEvent::Done => return println!("\n\n{address}"),
        AnswerEvent::Failed { message } => return error::AnswerFailed { message }.fail(),
        AnswerEvent::Text { text } => print!("{text}")?,
      }
    }

    error::AnswerLost { address }.fail()
  }

  fn send(&self, api: &Api, content: &str) -> Result<(Id, u64)> {
    #[derive(Deserialize)]
    struct Created {
      id: Id,
    }

    let mut draft = json!({ "attachments": [], "content": content });

    let Some(chat) = self.chat else {
      if let Some(model) = &self.model {
        draft["model"] = json!(model);
      }

      return Ok((api.post::<Created>("conversations", &draft)?.id, 0));
    };

    let newest = api.get::<EntryPage>(
      &format!("conversations/{chat}/entries"),
      &[("limit", "1"), ("order", "descending")],
    )?;

    if let Some(model) = &self.model {
      api.put(&format!("conversations/{chat}/model"), &json!(model))?;
    }

    api.post::<IgnoredAny>(&format!("conversations/{chat}/messages"), &draft)?;

    Ok((chat, newest.items.first().map_or(0, |entry| entry.id)))
  }
}
