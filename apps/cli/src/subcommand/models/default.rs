use super::*;

#[derive(Parser)]
pub(crate) struct Default {
  #[arg(help = "Name of the model, from `./lab models`")]
  model: ModelKey,
}

impl Default {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    Api::open(installation)?.put("workspace/default-model", &json!(self.model))?;

    println!("New chats use {}", self.model)
  }
}
