use super::*;

#[test]
fn download_failure() {
  Test::new()
    .answer("docker compose --profile computer pull", "exit 1")
    .args(["computer"])
    .stderr(
      "\
error: Could not download the computer. Try again later.
  `docker compose --profile computer pull --policy missing --quiet computer` failed: exit status: 1
",
    )
    .stdout("Getting the computer ready. The first time, this downloads about 1 GB.\n")
    .failure();
}

#[test]
fn on_and_off() {
  Test::new()
    .args(["computer"])
    .settings(
      "\
LAB_ORIGIN=http://localhost:3000
LAB_PORT=1
LAB_VERSION=foo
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
    .success()
    .args(["computer", "off"])
    .settings("LAB_ORIGIN=http://localhost:3000\nLAB_PORT=1\nLAB_VERSION=foo\nCOMPOSE_PROFILES=\n")
    .stdout(
      "\
Lab is running at http://localhost:3000
The computer is off. Its files are kept for next time.
",
    )
    .success();
}
