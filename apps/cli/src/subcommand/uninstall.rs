use super::*;

#[derive(Parser)]
pub(crate) struct Uninstall {
  #[arg(help = "Delete without asking", long)]
  yes: bool,
}

impl Uninstall {
  fn confirm(installation: &Installation) -> Result {
    println!("This deletes Lab with every chat and file, and the files on its computer.")?;
    println!(
      "Your backups and settings stay in {}.",
      installation.directory
    )?;
    print!("Type DELETE to go on: ")?;

    let mut answer = String::new();

    File::open("/dev/tty")
      .and_then(|terminal| BufReader::new(terminal).read_line(&mut answer))
      .context(error::UninstallAsk)?;

    ensure! {
      answer.trim_end() == "DELETE",
      error::UninstallCanceled,
    }

    Ok(())
  }

  pub(crate) fn run(self, installation: Installation) -> Result {
    if !self.yes {
      Self::confirm(&installation)?;
    }

    if installation.running()? {
      installation
        .inside()
        .arg("backup")
        .guard()
        .context(error::UninstallBackup)?;
    }

    let images = installation
      .compose()
      .args(["--profile", "*", "config", "--images"])
      .read()?;

    installation
      .compose()
      .args(["--progress", "quiet", "--profile", "*", "down", "--volumes"])
      .guard()?;

    Command::new("docker")
      .args(["image", "rm"])
      .args(
        images
          .lines()
          .filter(|image| !image.starts_with("postgres:")),
      )
      .silent()
      .guard()
      .ok();

    println!(
      "Lab is gone. To install it again, run `./lab start`. To delete your backups too, delete {}.",
      installation.directory,
    )
  }
}
