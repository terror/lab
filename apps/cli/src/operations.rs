use super::*;

pub(crate) struct Operations(Vec<Operation>);

impl Operations {
  const LIMIT: usize = 1_000;
  const VERSION: u32 = 1;

  pub(crate) fn extend(&self, command: clap::Command) -> clap::Command {
    self
      .0
      .iter()
      .fold(command, |command, operation| operation.add(command))
  }

  pub(crate) fn find<'a>(&self, matches: &'a ArgMatches) -> Option<(&Operation, &'a ArgMatches)> {
    let mut command = Vec::new();
    let mut matches = matches;

    while let Some((name, next)) = matches.subcommand() {
      command.push(name);
      matches = next;
    }

    self
      .0
      .iter()
      .find(|operation| operation.command == command)
      .map(|operation| (operation, matches))
  }

  pub(crate) fn load() -> Self {
    Self(serde_json::from_str(include_str!("../commands.json")).unwrap())
  }

  fn read(list: CommandList) -> Option<Self> {
    if list.version > Self::VERSION {
      return None;
    }

    let own = Arguments::command();

    let mut command = own.clone();
    let mut operations = Vec::new();

    let served = list
      .commands
      .into_iter()
      .take(Self::LIMIT)
      .filter_map(|value| serde_json::from_value(value).ok());

    for operation in served.chain(Self::load().0) {
      if operation.fits(&own, &command) {
        command = operation.add(command);
        operations.push(operation);
      }
    }

    Some(Self(operations))
  }

  pub(crate) fn served() -> Option<Self> {
    // `lab update` keeps a Lab on this computer on the same version as `lab`.
    let Ok(Lab::Elsewhere(account)) = Lab::find() else {
      return None;
    };

    Self::read(Api::elsewhere(&account).commands().ok()?)
  }
}

#[cfg(test)]
mod tests {
  use {super::*, pretty_assertions::assert_eq};

  fn added(commands: Vec<Value>) -> Vec<String> {
    let operations = Operations::read(CommandList {
      commands,
      version: Operations::VERSION,
    })
    .unwrap();

    operations.extend(Arguments::command()).debug_assert();

    let built_in = Operations::load();

    operations
      .0
      .iter()
      .map(|operation| operation.command.join(" "))
      .filter(|name| {
        !built_in
          .0
          .iter()
          .any(|operation| operation.command.join(" ") == *name)
      })
      .collect()
  }

  #[test]
  fn built_in_commands_stay() {
    let changed = command(
      &["schedules", "rename"],
      json!({ "parameters": [{ "kind": "foo" }] }),
    );

    let operations = Operations::read(CommandList {
      commands: vec![changed],
      version: Operations::VERSION,
    })
    .unwrap();

    assert_eq!(operations.0.len(), Operations::load().0.len());
  }

  fn command(command: &[&str], extra: Value) -> Value {
    let mut value = json!({
      "about": "foo",
      "asks": null,
      "command": command,
      "method": "GET",
      "name": command.join("_"),
      "parameters": [],
      "path": "foo",
      "set": {},
    });

    value
      .as_object_mut()
      .unwrap()
      .extend(extra.as_object().unwrap().clone());

    value
  }

  #[test]
  fn lists_that_need_a_newer_lab_are_left() {
    assert!(
      Operations::read(CommandList {
        commands: Vec::new(),
        version: Operations::VERSION + 1,
      })
      .is_none()
    );
  }

  #[test]
  fn only_commands_that_work_here_are_used() {
    let query = |name: &str, kind: &str| {
      json!({
        "about": "foo",
        "default": null,
        "field": name,
        "kind": kind,
        "name": name,
        "place": "query",
      })
    };

    let added = added(vec![
      command(&["foo"], json!({})),
      command(&["foo", "bar"], json!({ "parameters": [parameter("baz")] })),
      command(&["chats", "foo"], json!({ "unknown": true })),
      command(&["chats"], json!({})),
      command(&["foo"], json!({ "about": "twice" })),
      command(&["update"], json!({})),
      command(&["chats", "read"], json!({})),
      command(&["one", "two", "three"], json!({})),
      command(&[], json!({})),
      command(&["Foo Bar"], json!({})),
      command(&["--help"], json!({})),
      command(&["help"], json!({})),
      command(&["escape"], json!({ "about": "\u{1b}[31mfoo" })),
      command(&["method"], json!({ "method": "TRACE" })),
      command(
        &["same"],
        json!({ "parameters": [parameter("foo"), parameter("foo")] }),
      ),
      command(&["yes"], json!({ "parameters": [parameter("yes")] })),
      command(&["update", "foo"], json!({})),
      command(&["switch"], json!({})),
      command(&["models", "foo"], json!({})),
      command(&["long".repeat(20).as_str()], json!({})),
      command(&["wordy"], json!({ "about": "foo".repeat(1_000) })),
      command(
        &["early"],
        json!({ "parameters": [query("foo", "string"), parameter("bar")] }),
      ),
      command(
        &["count"],
        json!({ "parameters": [query("foo", "integer"), parameter("bar")] }),
      ),
      json!("foo"),
    ]);

    assert_eq!(
      added,
      ["foo", "foo bar", "chats foo", "models foo", "count"],
    );
  }

  fn parameter(name: &str) -> Value {
    json!({
      "about": "foo",
      "default": null,
      "field": name,
      "kind": "string",
      "name": name,
      "place": "body",
    })
  }

  #[test]
  fn the_built_in_list_fits() {
    let Operations(built_in) = Operations::load();

    let list = CommandList {
      commands: serde_json::from_str(include_str!("../commands.json")).unwrap(),
      version: Operations::VERSION,
    };

    assert_eq!(Operations::read(list).unwrap().0.len(), built_in.len());
  }
}
