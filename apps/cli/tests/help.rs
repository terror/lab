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
  start                                              Start Lab
  stop                                               Stop Lab
  restart                                            Stop Lab and start it again
  update [VERSION]                                   Update Lab to the latest version
  address [URL]                                      See the address people open Lab at, or change it
  logs                                               Show what Lab is doing
  uninstall                                          Delete Lab, but keep your backups

Check on it
  status                                             See the version, address and default model
  doctor                                             Check that everything works, and how to fix what doesn’t
  usage                                              See what your chats used lately
  usage budget                                       See what you spent this month, and your budget
  usage remove-budget                                Remove your monthly budget
  usage set-budget <AMOUNT>                          Set how many dollars you want to spend a month

Back up
  backup                                             Back up Lab now
  backups                                            See your backups, the newest last
  restore <BACKUP>                                   Go back to a backup

Add to it
  computer [off]                                     Give Lab a computer for code and files, or turn it off
  dictation [off]                                    Write down what people say here, or turn it off
  searxng [off]                                      Search the web with your own SearXNG, or turn it off

Chats
  ask <MESSAGE>...                                   Ask Lab something
  chats                                              See your latest chats
  chats delete <CHAT>                                Move a chat to the trash
  chats purge <CHAT>                                 Delete a chat in the Trash forever
  chats read <CHAT>                                  Read a chat
  chats rename <CHAT> <TITLE>                        Rename a chat
  chats restore <CHAT>                               Take a chat out of the Trash
  search <WORDS>...                                  Search your chats
  trash                                              See what’s in your Trash
  trash empty                                        Empty the Trash

Projects
  projects                                           See your projects
  projects create <NAME>                             Create a project
  projects delete <PROJECT>                          Move a project and its chats to the Trash
  projects delete-file <PROJECT> <FILE>              Delete a file from a project
  projects files <PROJECT>                           See the files in a project
  projects instruct <PROJECT> <INSTRUCTIONS>         Set what Lab should know in a project’s chats
  projects purge <PROJECT>                           Delete a project in the Trash forever
  projects rename <PROJECT> <NAME>                   Rename a project
  projects restore <PROJECT>                         Take a project out of the Trash, with its chats

What Lab knows
  memory                                             See what Lab remembers about you
  memory add <TEXT>                                  Have Lab remember something
  memory edit <MEMORY> <TEXT>                        Change what a memory says
  memory forget <MEMORY>                             Have Lab forget something
  skills                                             See your skills
  skills create <NAME> <DESCRIPTION> <INSTRUCTIONS>  Teach Lab a skill
  skills delete <SKILL>                              Delete a skill

Scheduled tasks
  schedules                                          See your scheduled tasks
  schedules create <TITLE> <WHEN> <PROMPT>           Schedule something for Lab to do
  schedules delete <TASK>                            Delete a scheduled task
  schedules pause <TASK>                             Pause a scheduled task
  schedules rename <TASK> <TITLE>                    Rename a scheduled task
  schedules resume <TASK>                            Resume a paused task
  schedules run <TASK>                               Run a scheduled task now

People
  people                                             See who uses Lab
  people invite <EMAIL>                              Invite someone
  people limit <EMAIL> <AMOUNT>                      Set how many dollars someone can spend a month
  people link [EMAIL]                                Get a link to set a password, yours if you leave out the email
  people remove <EMAIL>                              Remove someone, or cancel their invite
  people restore <EMAIL>                             Give someone their access back
  people suspend <EMAIL>                             Pause someone’s access

Models
  models                                             See the models people can use
  models default <MODEL>                             Choose the model new chats use
  models test <MODEL>                                Check that a local model works with Lab, and how fast
  providers                                          See what’s connected, or everything that can be
  providers connect <PROVIDER>                       Connect a provider, such as `local` for your own models
  providers disconnect <PROVIDER>                    Disconnect a provider and forget its key
",
      )
      .success();
  }

  case([]);
  case(["--help"]);
  case(["-h"]);
  case(["help"]);
}
