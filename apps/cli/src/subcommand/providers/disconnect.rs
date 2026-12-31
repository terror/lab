use super::*;

#[derive(Parser)]
pub(crate) struct Disconnect {
  #[arg(help = "Name of the provider, from `./lab providers`")]
  provider: String,
}

impl Disconnect {
  pub(crate) fn run(self, installation: &Installation) -> Result {
    let api = Api::open(installation)?;

    Provider::find(&api, &self.provider)?.disconnect(&api)
  }
}
