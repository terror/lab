use super::*;

#[test]
fn failure_starts_lab_again() {
  Test::new()
    .answer(
      "docker compose --progress quiet run --rm --no-deps -T lab lab restore",
      "exit 1",
    )
    .args(["restore", "foo"])
    .backup("foo")
    .stderr(
      "\
error: Could not restore foo
  `docker compose --progress quiet run --rm --no-deps -T lab lab restore foo` failed: exit status: 1
",
    )
    .stdout("Lab is running at http://localhost:3000\n")
    .failure();
}

#[test]
fn missing() {
  Test::new()
    .args(["restore", "foo"])
    .stderr("error: There is no backup named foo\n")
    .failure();
}
