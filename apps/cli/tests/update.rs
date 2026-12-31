use super::*;

const DOWNLOAD: &str = "cp lab lab.new; echo >> lab.new";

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
      "docker compose up --detach --quiet-pull --remove-orphans",
      "if grep -q LAB_VERSION=bar .env; then exit 1; fi",
    )
    .answer(
      "docker compose --file compose.yaml.new --progress quiet run --rm --no-deps -T lab lab backup",
      "mkdir backups/2026-01-01T03-04-05.678Z",
    )
    .answer("docker compose --progress quiet run", "echo \"$*\" > restored")
    .args(["update", "bar"])
    .backup("2026-01-02T03-04-05.678Z")
    .stderr(
      "
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
Going back to Lab foo
error: Lab bar did not start, so you are back on foo with everything as it was. The reason is above.
",
    )
    .stdout(
      "\
Updating Lab from foo to bar
Backing Lab up first. It’s off until the update is done, which can take a few minutes.
Backing up what you have now, then going back to 2026-01-01T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();

  assert_eq!(test.read("compose.yaml"), "foo");
  assert_eq!(
    test.read("restored"),
    "compose --progress quiet run --rm --no-deps -T lab lab restore 2026-01-01T03-04-05.678Z\n",
  );
  assert_eq!(
    fs::read(test.directory().join("lab")).unwrap(),
    fs::read(env!("CARGO_BIN_EXE_lab")).unwrap(),
  );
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
      "{ tail -n 3 commands; echo \"$LAB_VERSION\"; } > saved",
    )
    .args(["update", "bar"])
    .settings("LAB_ORIGIN=http://localhost:3000\nLAB_PORT=1\nLAB_VERSION=bar\n")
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
