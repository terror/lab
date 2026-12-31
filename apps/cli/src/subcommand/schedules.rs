use super::*;

mod pause;
mod resume;
mod run;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Pause a scheduled task")]
  Pause(pause::Pause),
  #[command(about = "Resume a paused task")]
  Resume(resume::Resume),
  #[command(about = "Run a scheduled task now")]
  Run(run::Run),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct Schedules {
  #[command(subcommand)]
  command: Option<Command>,
}

impl Schedules {
  fn list(installation: &Installation) -> Result {
    #[derive(Deserialize)]
    struct Listing {
      tasks: Vec<Task>,
    }

    let listing = Api::open(installation)?.get::<Listing>("schedules", &[])?;

    println!(
      "{}",
      Table {
        empty: "No scheduled tasks yet",
        headings: &["Task", "Title", "When", "Next"],
        rows: listing
          .tasks
          .into_iter()
          .map(|task| {
            vec![
              task.id.to_string(),
              task.title.clone(),
              task.description.clone(),
              task.next(),
            ]
          })
          .collect(),
      },
    )
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    match self.command {
      None => Self::list(&installation),
      Some(Command::Pause(pause)) => pause.run(&installation),
      Some(Command::Resume(resume)) => resume.run(&installation),
      Some(Command::Run(run)) => run.run(&installation),
    }
  }
}
