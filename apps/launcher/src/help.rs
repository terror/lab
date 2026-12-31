use super::*;

pub(crate) struct Help(clap::Command);

impl Help {
  pub(crate) fn new() -> Self {
    Self(Arguments::command())
  }
}

impl Display for Help {
  fn fmt(&self, f: &mut Formatter) -> fmt::Result {
    writeln!(f, "Usage: ./lab COMMAND")?;
    writeln!(f)?;
    writeln!(f, "Server")?;

    for command in self
      .0
      .get_subcommands()
      .filter(|command| !command.is_hide_set())
    {
      if let Some(about) = command.get_about() {
        writeln!(f, "  {:<11}{about}", command.get_name())?;
      }
    }

    Ok(())
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn display() {
    assert_eq!(
      Help::new().to_string(),
      "\
Usage: ./lab COMMAND

Server
  address    See the address people open Lab at, or change it
  computer   Give Lab a computer for code and files, or turn it off
  dictation  Write down what people say here, or turn it off
  logs       Show what Lab is doing
  restart    Stop Lab and start it again
  searxng    Search the web with your own SearXNG, update it or turn it off
  start      Start Lab
  stop       Stop Lab
  uninstall  Delete Lab, but keep your backups
  update     Update Lab to the latest version
",
    );
  }
}
