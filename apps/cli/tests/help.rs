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
  chats answer <CHAT> <ANSWER>                       Answer what Lab asks you in a chat
  chats compact <CHAT>                               Sum up a long chat, so Lab has less to read
  chats delete <CHAT>                                Move a chat to the trash
  chats fork <CHAT>                                  Copy a chat into a new one, to go another way from here
  chats leave <CHAT>                                 Leave a chat someone shared with you
  chats model <CHAT> <MODEL>                         Choose the model a chat uses
  chats move <CHAT> <PROJECT>                        Move a chat into a project
  chats pin <CHAT>                                   Pin a chat to the top of your list
  chats purge <CHAT>                                 Delete a chat in the Trash forever
  chats question <CHAT>                              See what Lab asks you in a chat
  chats read <CHAT>                                  Read a chat
  chats rename <CHAT> <TITLE>                        Rename a chat
  chats restore <CHAT>                               Take a chat out of the Trash
  chats retry <CHAT>                                 Try again after an answer failed
  chats share <CHAT> <PERSON>                        Share a chat with someone who uses this Lab
  chats shared                                       See the chats you share with others
  chats stop <CHAT>                                  Stop Lab while it answers
  chats take-out <CHAT>                              Take a chat out of its project
  chats think <CHAT> <LEVEL>                         Choose how much Lab thinks in a chat
  chats unpin <CHAT>                                 Unpin a chat
  chats unshare <CHAT> <PERSON>                      Remove someone from a chat you share
  search <WORDS>...                                  Search your chats
  trash                                              See what’s in your Trash
  trash empty                                        Empty the Trash

Projects
  projects                                           See your projects
  projects add-file <PROJECT> <NAME> <TEXT>          Add a file with some text to a project
  projects create <NAME>                             Create a project
  projects delete <PROJECT>                          Move a project and its chats to the Trash
  projects delete-file <PROJECT> <FILE>              Delete a file from a project
  projects files <PROJECT>                           See the files in a project
  projects instruct <PROJECT> <INSTRUCTIONS>         Set what Lab should know in a project’s chats
  projects purge <PROJECT>                           Delete a project in the Trash forever
  projects rename <PROJECT> <NAME>                   Rename a project
  projects restore <PROJECT>                         Take a project out of the Trash, with its chats

Apps and files
  apps                                               See the apps you can open
  apps add-home <CHAT> <APP>                         Add an app to your home screen
  apps copy <CHAT> <APP>                             Copy an app into a new chat of yours
  apps delete <CHAT> <APP>                           Delete an app
  apps go-back <CHAT> <APP> <VERSION>                Go back to an earlier version of an app
  apps leave <CHAT> <APP>                            Leave an app someone shared with you
  apps move <CHAT> <APP> <PROJECT>                   Put an app in a project
  apps people <CHAT> <APP>                           See who you share an app with on its own
  apps remove-home <CHAT> <APP>                      Take an app off your home screen
  apps rename <CHAT> <APP> <TITLE>                   Rename an app
  apps share <CHAT> <APP> <PERSON>                   Share an app without its chat
  apps take-out <CHAT> <APP>                         Take an app out of its project
  apps unshare <CHAT> <APP> <PERSON>                 Stop sharing an app with someone
  apps versions <CHAT> <APP>                         See earlier versions of an app
  documents <CHAT>                                   See the documents edited in a chat
  documents go-back <DOCUMENT> <VERSION>             Go back to an earlier version of a document
  documents versions <DOCUMENT>                      See earlier versions of a document
  library                                            See the latest files and pictures in your chats
  library search <WORDS>...                          Find a file or picture by its name

What Lab knows
  memory                                             See what Lab remembers about you
  memory add <TEXT>                                  Have Lab remember something
  memory clear-instructions                          Clear what Lab knows in every chat
  memory edit <MEMORY> <TEXT>                        Change what a memory says
  memory forget <MEMORY>                             Have Lab forget something
  memory ignore-chats                                Stop Lab from looking at your other chats
  memory instruct <INSTRUCTIONS>                     Set what Lab should know in every chat
  memory keep-merged                                 Keep the memories Lab merged
  memory undo-merged                                 Bring back the memories Lab merged
  memory use-chats                                   Let Lab look at your other chats
  skills                                             See your skills
  skills create <NAME> <DESCRIPTION> <INSTRUCTIONS>  Teach Lab a skill
  skills delete <SKILL>                              Delete a skill
  skills describe <SKILL> <DESCRIPTION>              Change when Lab uses a skill
  skills edit <SKILL> <INSTRUCTIONS>                 Change what a skill says
  skills rename <SKILL> <NAME>                       Rename a skill
  connectors                                         See the services Lab is connected to
  connectors add <NAME> <URL>                        Connect Lab to a service
  connectors allow <CONNECTOR> <TOOL>                Let Lab use a tool without asking you
  connectors ask <CONNECTOR> <TOOL>                  Have Lab ask you before it uses a tool
  connectors block <CONNECTOR> <TOOL>                Stop Lab from using a tool
  connectors delete <CONNECTOR>                      Disconnect Lab from a service
  connectors reconnect <CONNECTOR>                   Try to connect to a service again
  connectors rename <CONNECTOR> <NAME>               Rename a connector
  connectors services                                See services Lab knows how to connect to
  connectors tools <CONNECTOR>                       See what Lab can do with a connector
  connectors turn-off <CONNECTOR>                    Stop using a connector for now
  connectors turn-on <CONNECTOR>                     Use a connector again

Scheduled tasks
  schedules                                          See your scheduled tasks
  schedules create <TITLE> <WHEN> <PROMPT>           Schedule something for Lab to do
  schedules delete <TASK>                            Delete a scheduled task
  schedules pause <TASK>                             Pause a scheduled task
  schedules rename <TASK> <TITLE>                    Rename a scheduled task
  schedules resume <TASK>                            Resume a paused task
  schedules run <TASK>                               Run a scheduled task now
  schedules runs <TASK>                              See what a scheduled task did lately

People
  people                                             See who uses Lab
  people invite <EMAIL>                              Invite someone
  people limit <EMAIL> <AMOUNT>                      Set how many dollars someone can spend a month
  people link [EMAIL]                                Get a link to set a password, yours if you leave out the email
  people purge <EMAIL>                               Delete someone you removed now, with all their chats
  people remove <EMAIL>                              Remove someone, or cancel their invite
  people restore <EMAIL>                             Give someone their access back
  people suspend <EMAIL>                             Pause someone’s access

Models
  models                                             See the models people can use
  models all                                         See every model and whether people may use it
  models allow <MODEL>                               Let people use a model
  models allow-all                                   Let people use every model, also ones added later
  models block <MODEL>                               Stop people from using a model
  models default <MODEL>                             Choose the model new chats use
  models images                                      See the models that can make pictures
  models test <MODEL>                                Check that a local model works with Lab, and how fast
  models use-for-images <MODEL>                      Choose the model that makes pictures
  providers                                          See what’s connected, or everything that can be
  providers connect <PROVIDER>                       Connect a provider, such as `local` for your own models
  providers disconnect <PROVIDER>                    Disconnect a provider and forget its key

Settings
  settings                                           See your settings
  settings code-font <FONT>                          Set the font for code
  settings computer                                  See Lab’s computer and what it may reach
  settings follow-up <CHOICE>                        Set what a message does while Lab answers
  settings font <FONT>                               Set the font
  settings font-size <SIZE>                          Set the size of text
  settings hide-line-numbers                         Hide line numbers in code
  settings name <NAME>                               Change your name
  settings network <CHOICE>                          Set which websites Lab’s computer can reach
  settings reset-computer                            Start over with a fresh computer
  settings show-line-numbers                         Show line numbers in code
  settings sort-chats <ORDER>                        Set how your chats are sorted
  settings stop-computer                             Stop Lab’s computer until it needs it again
  settings theme <THEME>                             Set the colors

Your own scripts
  sdk                                                Get a TypeScript file for using Lab in your own scripts
",
      )
      .success();
  }

  case([]);
  case(["--help"]);
  case(["-h"]);
  case(["help"]);
}
