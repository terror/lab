use super::*;

#[test]
fn backup_failure() {
  Test::new()
    .answer("docker compose exec -T lab lab backup", "exit 1")
    .args(["uninstall", "--yes"])
    .running()
    .stderr(
      "\
error: Could not make a last backup. To go on without one, run `./lab stop` first.
  `docker compose exec -T lab lab backup` failed: exit status: 1
",
    )
    .failure();
}

#[test]
fn success() {
  let test = Test::new();

  let stdout = format!(
    "Lab is gone. To install it again, run `./lab start`. To delete your backups too, delete {}.\n",
    test.directory().display(),
  );

  test
    .answer(
      "docker compose --profile * config --images",
      "echo foo; echo postgres:17",
    )
    .args(["uninstall", "--yes"])
    .commands(
      "\
docker compose ps --quiet --status running lab
docker compose exec -T lab lab backup
docker compose --profile * config --images
docker compose --progress quiet --profile * down --volumes
docker image rm foo
",
    )
    .running()
    .stdout(&stdout)
    .success();
}
