use {super::*, test::UPDATED};

const DOWNLOAD: &str = "cp lab lab.new; echo >> lab.new";

const SAVED: &str = "mkdir backups/2026-01-03T03-04-05.678Z";

#[test]
fn backup_failure() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .answer("docker compose --file compose.yaml.new --progress", "exit 1")
    .args(["update", "bar"])
    .stderr(
      "\
error: Could not back Lab up, so it wasn’t updated. The reason is above.
  `docker compose --file compose.yaml.new --progress quiet run --rm --no-deps -T lab lab backup` failed: exit status: 1
",
    )
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();

  assert_eq!(test.read("compose.yaml"), "foo");
  assert!(!test.directory().join("compose.yaml.new").exists());
  assert!(!test.directory().join("lab.new").exists());
}

#[test]
fn backup_failure_is_shown_when_lab_does_not_start_either() {
  #[track_caller]
  fn case(test: Test, stdout: &str) {
    test
      .answer("curl", DOWNLOAD)
      .answer("docker compose --file compose.yaml.new --progress", "exit 1")
      .answer(
        "docker compose up --detach --quiet-pull --remove-orphans",
        "exit 1",
      )
      .stderr(
        "
error: Could not back Lab up, so it wasn’t updated. The reason is above.
  `docker compose --file compose.yaml.new --progress quiet run --rm --no-deps -T lab lab backup` failed: exit status: 1
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
",
      )
      .stdout(stdout)
      .failure();
  }

  case(
    Test::new().args(["update", "bar"]),
    "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
",
  );

  case(
    Test::new().args(["start"]).interrupted(false, false),
    "\
Finishing the update to Lab bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Going back to Lab foo
",
  );
}

#[test]
fn backup_missing() {
  Test::new()
    .answer("curl", DOWNLOAD)
    .args(["update", "bar"])
    .stderr(
      "error: Could not find the backup that was made before the update, so Lab wasn’t updated\n",
    )
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();
}

#[test]
fn elsewhere() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .args(["update", "bar"])
    .elsewhere()
    .stdout("The `lab` on this computer is now version bar\n")
    .success();

  assert!(test.read("commands").starts_with("curl "));
  assert_ne!(
    fs::read(test.directory().join("lab")).unwrap(),
    fs::read(env!("CARGO_BIN_EXE_lab")).unwrap(),
  );
}

#[test]
fn failure_goes_back() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .answer(
      "docker compose --progress quiet rm --stop --force lab",
      "{ echo rm; cat update.json; echo; } >> marks",
    )
    .answer(
      "docker compose up --detach --quiet-pull --remove-orphans",
      "{ echo up; cat update.json; echo; } >> marks; if grep -q LAB_VERSION=bar .env; then exit 1; fi",
    )
    .answer("docker compose --file compose.yaml.new --progress", SAVED)
    .answer(
      "docker compose --file compose.yaml.old --progress",
      "cmp lab lab.new; echo \"$* $LAB_VERSION\" > restored; cat .env >> restored",
    )
    .args(["update", "bar"])
    .backup("2026-01-02T03-04-05.678Z")
    .stderr(
      "
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
error: Lab bar did not start, so you are back on foo with everything as it was. The reason is above.
",
    )
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Going back to Lab foo
Backing up what you have now, then going back to 2026-01-03T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();

  assert_eq!(test.read("compose.yaml"), "foo");
  assert_eq!(
    test.read("restored"),
    format!(
      "\
compose --file compose.yaml.old --progress quiet run --rm --no-deps -T lab lab restore 2026-01-03T03-04-05.678Z foo
{UPDATED}"
    ),
  );
  assert_eq!(
    test.read("marks"),
    r#"rm
{"backup":"2026-01-03T03-04-05.678Z","previous":"foo","started":false,"undoing":false,"version":"bar"}
up
{"backup":"2026-01-03T03-04-05.678Z","previous":"foo","started":true,"undoing":false,"version":"bar"}
rm
{"backup":"2026-01-03T03-04-05.678Z","previous":"foo","started":true,"undoing":true,"version":"bar"}
up
{"backup":"2026-01-03T03-04-05.678Z","previous":"foo","started":false,"undoing":true,"version":"bar"}
"#,
  );
  assert_eq!(
    fs::read(test.directory().join("lab")).unwrap(),
    fs::read(env!("CARGO_BIN_EXE_lab")).unwrap(),
  );
  assert!(!test.directory().join("update.json").exists());
}

#[test]
fn interrupted() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N], undoing: bool, expected: &str) {
    Test::new()
      .args(arguments)
      .interrupted(false, undoing)
      .stderr(&format!("error: {expected}\n"))
      .failure();
  }

  const UNDO: &str = "Going back to Lab foo was interrupted. Run `./lab start` to finish it.";

  const UPDATE: &str = "The update to Lab bar was interrupted. Run `./lab start` to finish it, or `./lab update foo` to go back.";

  case(["backup"], false, UPDATE);
  case(["computer"], false, UPDATE);
  case(["status"], false, UPDATE);
  case(["status"], true, UNDO);
  case(["update", "baz"], false, UPDATE);
}

#[test]
fn interrupted_backup_failure() {
  let test = Test::new()
    .answer("docker compose --file compose.yaml.new", "exit 1")
    .args(["start"])
    .interrupted(false, false)
    .stderr(
      "\
error: Could not back Lab up, so it wasn’t updated. The reason is above.
  `docker compose --file compose.yaml.new --progress quiet run --rm --no-deps -T lab lab backup` failed: exit status: 1
",
    )
    .stdout(
      "\
Finishing the update to Lab bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Going back to Lab foo
Lab is running at http://localhost:3000
",
    )
    .failure();

  assert_eq!(test.read("compose.yaml"), "old");
  assert_eq!(test.read("lab"), "old");
  assert!(!test.directory().join("update.json").exists());
}

#[test]
fn interrupted_by_an_earlier_version() {
  let test = Test::new();

  fs::write(test.directory().join("compose.yaml.old"), "bar").unwrap();

  let test = test
    .args(["update", "foo"])
    .stdout("Lab is running at http://localhost:3000\n")
    .success();

  assert!(!test.directory().join("compose.yaml.old").exists());
}

#[test]
fn interrupted_failure() {
  let test = Test::new()
    .answer("docker compose up --detach --quiet-pull --remove-orphans", "exit 1")
    .args(["start"])
    .interrupted(true, false)
    .settings(UPDATED)
    .stderr(
      "
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
error: Lab bar did not start. The reason is above. To go back to foo as it was before the update, run `./lab update foo`.
",
    )
    .stdout("Finishing the update to Lab bar\n")
    .failure()
    .args(["update", "foo"])
    .settings(UPDATED)
    .stderr("error: There is no backup named 2026-01-02T03-04-05.678Z\n")
    .stdout("Going back to Lab foo\n")
    .failure()
    .answer("docker compose --file compose.yaml.old", "exit 1")
    .args(["update", "foo"])
    .backup("2026-01-02T03-04-05.678Z")
    .settings(UPDATED)
    .stderr(
      "\
error: Could not go back to Lab foo, so Lab is off. Run `./lab start` to try again, or `./lab update bar` to stay on bar.
  Could not restore 2026-01-02T03-04-05.678Z
  `docker compose --file compose.yaml.old --progress quiet run --rm --no-deps -T lab lab restore 2026-01-02T03-04-05.678Z` failed: exit status: 1
",
    )
    .stdout(
      "\
Going back to Lab foo
Backing up what you have now, then going back to 2026-01-02T03-04-05.678Z. This can take a few minutes.
",
    )
    .failure()
    .args(["start"])
    .stdout(
      "\
Going back to Lab foo
Backing up what you have now, then going back to 2026-01-02T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .success();

  assert_eq!(test.read("compose.yaml"), "old");
  assert_eq!(test.read("lab"), "old");
  assert!(!test.directory().join("update.json").exists());
}

#[test]
fn interrupted_success() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N], started: bool, saved: &str) {
    let test = Test::new()
      .answer("docker compose --file compose.yaml.new", SAVED)
      .args(arguments)
      .interrupted(started, false)
      .settings(UPDATED)
      .stdout(&format!(
        "\
Finishing the update to Lab bar
{saved}Lab is running at http://localhost:3000
"
      ))
      .success();

    assert_eq!(test.read("compose.yaml"), "new");
    assert!(!test.read("commands").contains("docker compose stop\n"));

    for name in [
      "compose.yaml.new",
      "compose.yaml.old",
      "lab.new",
      "lab.old",
      "update.json",
    ] {
      assert!(!test.directory().join(name).exists());
    }
  }

  const SAVING: &str =
    "Backing Lab up first. It’s off until the update is done, which can take a few minutes.\n";

  case(["restart"], false, SAVING);
  case(["start"], false, SAVING);
  case(["start"], true, "");
  case(["update", "bar"], true, "");
}

#[test]
fn interrupted_undo_keeps_new_chats() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N], undoing: bool) {
    let test = Test::new()
      .args(arguments)
      .backup("2026-01-02T03-04-05.678Z")
      .interrupted(false, undoing)
      .stdout(
        "\
Going back to Lab foo
Lab is running at http://localhost:3000
",
      )
      .success();

    assert_eq!(test.read("compose.yaml"), "old");
    assert_eq!(test.read("lab"), "old");
    assert!(!test.read("commands").contains("restore"));
    assert!(!test.directory().join("update.json").exists());
  }

  case(["start"], true);
  case(["update", "foo"], false);
}

#[test]
fn latest_is_installed() {
  Test::new()
    .answer(
      "curl",
      "echo https://github.com/terror/lab/releases/tag/foo",
    )
    .args(["update"])
    .stdout("Lab foo is the latest version\n")
    .success();
}

#[test]
fn older() {
  let test = Test::new();

  fs::write(
    test.directory().join(".env"),
    UPDATED.replace("bar", "0.10.0"),
  )
  .unwrap();

  test
    .answer("curl", DOWNLOAD)
    .answer("docker compose --file compose.yaml.new --progress", SAVED)
    .args(["update", "0.9.0"])
    .settings(&UPDATED.replace("bar", "0.9.0"))
    .stdout(
      "\
Updating Lab from 0.10.0 to 0.9.0
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Lab is running at http://localhost:3000
Lab 0.9.0 may not work with what 0.10.0 changed in your chats and settings.
Go back to the backup from just before you updated: find it with `./lab backups`, then run `./lab restore` with its name.
",
    )
    .success();
}

#[test]
fn older_failure() {
  let test = Test::new();

  fs::write(test.directory().join(".env"), "LAB_VERSION=0.10.0\n").unwrap();

  test
    .answer(
      "curl",
      "printf '#!/bin/sh\necho foo >&2; exit 1\n' > lab.new",
    )
    .args(["update", "0.9.0"])
    .settings("LAB_VERSION=0.10.0\n")
    .stderr("foo\n")
    .failure();
}

#[test]
fn pull_failure() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .answer("docker compose --file compose.yaml.new pull", "exit 1")
    .args(["update", "bar"])
    .stderr(
      "\
error: Could not download Lab bar. Try again later.
  `docker compose --file compose.yaml.new pull --quiet --policy missing lab postgres` failed: exit status: 1
",
    )
    .stdout("Updating Lab from foo to bar\n")
    .failure();

  assert!(!test.directory().join("compose.yaml.new").exists());
  assert!(!test.directory().join("lab.new").exists());
}

#[test]
fn success() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .answer(
      "docker compose --profile computer config --images",
      "echo lab:foo; echo postgres:17; echo lab:foo-computer",
    )
    .answer(
      "docker compose --file compose.yaml.new --progress",
      "{ tail -n 3 commands; echo \"$LAB_VERSION\"; } > saved; mkdir backups/2026-01-03T03-04-05.678Z",
    )
    .args(["update", "bar"])
    .settings(UPDATED)
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .success();

  assert_eq!(
    test.read("saved"),
    "\
docker compose stop lab
docker compose up --detach --quiet-pull --wait postgres
docker compose --file compose.yaml.new --progress quiet run --rm --no-deps -T lab lab backup
bar
",
  );
  assert_eq!(
    test.read("compose.yaml"),
    include_str!("../../../deploy/compose.yaml"),
  );
  assert!(
    test
      .read("commands")
      .ends_with("docker image rm lab:foo lab:foo-computer\n")
  );
  assert!(!test.directory().join("compose.yaml.old").exists());
  assert!(!test.directory().join("lab.old").exists());
}

#[test]
fn success_survives_what_comes_after() {
  let test = Test::new()
    .answer("curl", DOWNLOAD)
    .answer("docker compose --file compose.yaml.new --progress", SAVED)
    .answer(
      "docker compose logs --no-log-prefix --since",
      "grep -q LAB_VERSION=foo .env || exit 1",
    )
    .answer(
      "docker compose --profile computer config --images",
      "exit 1",
    )
    .args(["update", "bar"])
    .settings(UPDATED)
    .stderr("warning: `docker compose logs --no-log-prefix --since  lab` failed: exit status: 1\n")
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .success();

  assert!(!test.directory().join("update.json").exists());
}
