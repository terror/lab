use super::*;

#[test]
fn failure() {
  Test::new()
    .answer("docker compose up", "exit 1")
    .answer("docker compose logs", "echo foo")
    .args(["start"])
    .stderr(
      "
foo
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait` failed: exit status: 1
",
    )
    .failure();
}

#[test]
fn setup_link() {
  Test::new()
    .answer("docker compose ps", "echo foo")
    .answer("docker inspect", "echo bar")
    .answer(
      "docker compose logs",
      "echo 'Open this link to set up Lab: foo'; printf '\\033[2K%s\\n' 'Open this link to set up Lab: bar'; echo baz",
    )
    .args(["start"])
    .commands(
      "\
docker compose up --detach --quiet-pull --remove-orphans --wait
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} foo
docker compose logs --no-log-prefix --since bar lab
",
    )
    .stdout("Lab is running at http://localhost:3000\nOpen this link to set up Lab: bar\n")
    .success();
}
