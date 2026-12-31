use super::*;

#[test]
fn every_way_to_ask() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N]) {
    Test::new()
      .args(arguments)
      .stdout(
        "\
Usage: ./lab COMMAND

Run Lab
  start                            Start Lab
  stop                             Stop Lab
  restart                          Stop Lab and start it again
  update [VERSION]                 Update Lab to the latest version
  address [URL]                    See the address people open Lab at, or change it
  logs                             Show what Lab is doing
  uninstall                        Delete Lab, but keep your backups

Check on it
  status                           See the version, address and default model
  doctor                           Check that everything works, and how to fix what doesn’t
  usage                            See what your chats used lately

Back up
  backup                           Back up Lab now
  backups                          See your backups, the newest last
  restore <BACKUP>                 Go back to a backup

Add to it
  computer [off]                   Give Lab a computer for code and files, or turn it off
  dictation [off]                  Write down what people say here, or turn it off
  searxng [off]                    Search the web with your own SearXNG, or turn it off

Chats
  ask <MESSAGE>...                 Ask Lab something
  chats                            See your latest chats
  chats delete <CHAT>              Move a chat to the trash
  chats read <CHAT>                Read a chat
  chats rename <CHAT> <TITLE>      Rename a chat
  search <WORDS>...                Search your chats

Scheduled tasks
  schedules                        See your scheduled tasks
  schedules delete <TASK>          Delete a scheduled task
  schedules pause <TASK>           Pause a scheduled task
  schedules rename <TASK> <TITLE>  Rename a scheduled task
  schedules resume <TASK>          Resume a paused task
  schedules run <TASK>             Run a scheduled task now

People
  people                           See who uses Lab
  people invite <EMAIL>            Invite someone
  people limit <EMAIL> <AMOUNT>    Set how many dollars someone can spend a month
  people link [EMAIL]              Get a link to set a password, yours if you leave out the email
  people remove <EMAIL>            Remove someone, or cancel their invite
  people restore <EMAIL>           Give someone their access back
  people suspend <EMAIL>           Pause someone’s access

Models
  models                           See the models people can use
  models default <MODEL>           Choose the model new chats use
  models test <MODEL>              Check that a local model works with Lab, and how fast
  providers                        See what’s connected, or everything that can be
  providers connect <PROVIDER>     Connect a provider, such as `local` for your own models
  providers disconnect <PROVIDER>  Disconnect a provider and forget its key
",
      )
      .success();
  }

  case([]);
  case(["--help"]);
  case(["-h"]);
  case(["help"]);
}
