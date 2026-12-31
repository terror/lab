use super::*;

const DOWNLOAD: &str = "cp lab lab.new; echo >> lab.new";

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
      "if grep -q LAB_VERSION=bar .env; then mkdir backups/2026-01-03T03-04-05.678Z; exit 1; fi",
    )
    .answer("docker compose --progress quiet run", "touch restored")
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
Backing up what you have now, then going back to 2026-01-03T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();

  assert_eq!(test.read("compose.yaml"), "foo");
  assert_eq!(test.read("restored"), "");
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
    .args(["update", "bar"])
    .settings("LAB_ORIGIN=http://localhost:3000\nLAB_PORT=1\nLAB_VERSION=bar\n")
    .stdout("Updating Lab from foo to bar\nLab is running at http://localhost:3000\n")
    .success();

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
