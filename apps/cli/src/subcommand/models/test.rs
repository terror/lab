use super::*;

#[derive(Parser)]
pub(crate) struct Test {
  #[arg(help = "Name of the model, from `./lab models`")]
  model: ModelKey,
}

impl Test {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    #[derive(Deserialize)]
    struct Trial {
      verdict: String,
    }

    ensure! {
      self.model.provider == "local",
      error::ModelHosted,
    }

    let api = Api::open(installation)?;

    println!("This can take a few minutes…")?;

    let trial = api.post::<Trial>("providers/local/try", &json!({ "id": self.model.id }))?;

    println!("{}", trial.verdict)
  }
}
