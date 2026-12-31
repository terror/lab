use super::*;

#[derive(Parser)]
#[command(bin_name = Program.to_string(), disable_help_subcommand = true)]
pub(crate) struct Arguments {
  #[command(subcommand)]
  subcommand: Option<Subcommand>,
}

impl Arguments {
  pub(crate) fn read() -> Self {
    match Self::try_parse() {
      Err(err) if err.kind() == ErrorKind::DisplayHelp && env::args_os().len() == 2 => {
        Self { subcommand: None }
      }
      Err(err) => err.exit(),
      Ok(arguments) => arguments,
    }
  }

  pub(crate) fn run(self) -> Result {
    self.subcommand.unwrap_or(Subcommand::Help).run()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn documented_commands_exist() {
    let mut directories = vec![Utf8PathBuf::from("../../docs")];

    let mut commands = 0;

    while let Some(directory) = directories.pop() {
      for name in filesystem::names(&directory).unwrap() {
        let path = directory.join(name);

        if path.is_dir() {
          directories.push(path);
          continue;
        }

        if path.extension() != Some("md") {
          continue;
        }

        for line in filesystem::read_to_string(&path).unwrap().lines() {
          let Some((_, command)) = line
            .split_once("lab ")
            .map(|(before, command)| (before.trim_end_matches("./"), command))
            .filter(|(before, _)| before.is_empty() || before.ends_with("| "))
          else {
            continue;
          };

          Arguments::try_parse_from(iter::once("lab").chain(command.split_whitespace()))
            .unwrap_or_else(|err| panic!("{path}: {command}: {err}"));

          commands += 1;
        }
      }
    }

    assert!(commands > 20);
  }
}
