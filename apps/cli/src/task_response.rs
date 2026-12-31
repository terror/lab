use super::*;

#[derive(Deserialize)]
pub(crate) struct TaskResponse {
  pub(crate) task: Task,
}
