use super::*;

#[derive(Parser)]
pub(crate) struct Pause {
  #[arg(help = "Number of the task, from `lab schedules`")]
  task: Id,
}

impl Pause {
  pub(crate) fn run(self, lab: &Lab) -> Result {
    let TaskResponse { task } = lab.api()?.patch::<TaskResponse>(
      &format!("schedules/{}", self.task),
      &json!({ "enabled": false }),
    )?;

    println!("Paused {}", task.title)
  }
}
