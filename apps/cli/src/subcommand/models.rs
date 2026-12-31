use super::*;

mod default;
mod test;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Choose the model new chats use")]
  Default(default::Default),
  #[command(about = "Check that a local model works with Lab, and how fast")]
  Test(test::Test),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct Models {
  #[command(subcommand)]
  command: Option<Command>,
}

impl Models {
  fn list(installation: &Installation) -> Result {
    let Catalog { default, models } = Api::open(installation)?.get("models", &[])?;

    println!(
      "{}",
      Table {
        empty: "No models yet. Run `./lab providers connect local` to use your own.",
        headings: &["Model", "Name", "Context", ""],
        rows: models
          .into_iter()
          .map(|model| {
            let usual = default.as_ref() == Some(&model.key);

            vec![
              model.key.to_string(),
              model.name,
              Grouped(model.context_window).to_string(),
              if usual { "Default" } else { "" }.into(),
            ]
          })
          .collect(),
      },
    )
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    match self.command {
      None => Self::list(&installation),
      Some(Command::Default(default)) => default.run(&installation),
      Some(Command::Test(test)) => test.run(&installation),
    }
  }
}
