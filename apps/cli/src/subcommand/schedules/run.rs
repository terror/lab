use super::*;

#[derive(Parser)]
pub(crate) struct Run {
  #[arg(help = "Number of the task, from `./lab schedules`")]
  task: Id,
}

impl Run {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let TaskResponse { task } = Api::open(installation)?
      .post::<TaskResponse>(&format!("schedules/{}/run", self.task), &json!({}))?;

    println!("Started {}", task.title)
  }
}
