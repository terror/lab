use super::*;

#[derive(Parser)]
pub(crate) struct Resume {
  #[arg(help = "Number of the task, from `lab schedules`")]
  task: Id,
}

impl Resume {
  pub(crate) fn run(self, lab: &Lab) -> Result {
    let TaskResponse { task } = lab.api()?.patch::<TaskResponse>(
      &format!("schedules/{}", self.task),
      &json!({ "enabled": true }),
    )?;

    println!("Resumed {}", task.title)
  }
}
