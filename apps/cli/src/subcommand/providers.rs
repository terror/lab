use super::*;

mod connect;
mod disconnect;

#[derive(clap::Subcommand)]
enum Command {
  #[command(about = "Connect a provider, such as `local` for your own models")]
  Connect(connect::Connect),
  #[command(about = "Disconnect a provider and forget its key")]
  Disconnect(disconnect::Disconnect),
}

#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
pub(crate) struct Providers {
  #[arg(help = "Show everything that can be connected", long)]
  all: bool,
  #[command(subcommand)]
  command: Option<Command>,
}

impl Providers {
  fn list(&self, installation: &Installation) -> Result {
    println!(
      "{}",
      Table {
        empty: "Nothing is connected. Run `./lab providers --all` to see what can be.",
        headings: &["Provider", "Name", "For", ""],
        rows: Provider::list(&Api::open(installation)?)?
          .into_iter()
          .filter(|provider| provider.configured || self.all)
          .map(|provider| {
            vec![
              provider.id,
              provider.name,
              provider.kind_label,
              if provider.configured { "Connected" } else { "" }.into(),
            ]
          })
          .collect(),
      },
    )
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    match self.command {
      None => self.list(&installation),
      Some(Command::Connect(connect)) => connect.run(&installation),
      Some(Command::Disconnect(disconnect)) => disconnect.run(&installation),
    }
  }
}
