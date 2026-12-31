use super::*;

#[test]
fn every_way_to_ask() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N]) {
    Test::new()
      .args(arguments)
      .commands("docker compose --progress quiet run --rm --no-deps -T lab lab help\n")
      .stdout(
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
      )
      .success();
  }

  case([]);
  case(["--help"]);
  case(["-h"]);
  case(["help"]);
}
