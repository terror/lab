use super::*;

#[test]
fn busy() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N]) {
    let test = Test::new();

    let folder = File::open(test.directory()).unwrap();

    folder.lock().unwrap();

    test
      .args(arguments)
      .backup("2026-01-02T03-04-05.678Z")
      .stderr(
        "error: Another `lab` command is still running in this folder. Try again when it’s done.\n",
      )
      .failure();
  }

  case(["address", "https://foo.example"]);
  case(["backup"]);
  case(["computer"]);
  case(["dictation"]);
  case(["restart"]);
  case(["restore", "2026-01-02T03-04-05.678Z"]);
  case(["searxng"]);
  case(["start"]);
  case(["status"]);
  case(["stop"]);
  case(["uninstall", "--yes"]);
  case(["update", "bar"]);
}

#[test]
fn held_until_the_end() {
  let test = Test::new()
    .answer("docker compose up --detach", "./lab stop 2> second || true")
    .args(["start"])
    .stdout("Lab is running at http://localhost:3000\n")
    .success();

  assert_eq!(
    test.read("second"),
    "error: Another `lab` command is still running in this folder. Try again when it’s done.\n",
  );
}

#[test]
fn reading_is_never_blocked() {
  let test = Test::new();

  let folder = File::open(test.directory()).unwrap();

  folder.lock().unwrap();

  test
    .args(["address"])
    .stdout("People open Lab at http://localhost:3000\n")
    .success()
    .args(["backups"])
    .stdout("No backups yet\n")
    .success();
}

#[test]
fn settings_changed_meanwhile_are_kept() {
  Test::new()
    .answer(
      "docker compose --profile computer pull",
      "echo FOO=bar >> .env",
    )
    .args(["computer"])
    .settings(
      "\
LAB_ORIGIN=http://localhost:3000
LAB_PORT=1
LAB_VERSION=foo
FOO=bar
COMPOSE_PROFILES=computer
LAB_SANDBOX_PROVIDER=local
",
    )
    .stdout(
      "\
Getting the computer ready. The first time, this downloads about 1 GB.
Lab is running at http://localhost:3000
Lab can now run code and work with files on its own computer here
",
    )
    .success();
}
