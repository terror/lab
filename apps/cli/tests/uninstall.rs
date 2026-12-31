use super::*;

#[test]
fn backup_failure() {
  Test::new()
    .answer("docker compose exec -T lab lab backup", "exit 1")
    .args(["uninstall", "--yes"])
    .running()
    .stderr(
      "\
error: Could not make a last backup. To go on without one, add `--no-backup`.
  `docker compose exec -T lab lab backup` failed: exit status: 1
",
    )
    .failure();
}

#[test]
fn success() {
  #[track_caller]
  fn case<const N: usize>(test: Test, arguments: [&str; N], backup: &str) {
    let stdout = format!(
      "Lab is gone. To install it again, run `./lab start`. To delete your backups too, delete {}.\n",
      test.directory().display(),
    );

    let commands = format!(
      "\
docker ps --format {{{{.Names}}}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
{backup}docker compose --profile * config --images
docker compose --progress quiet --profile * down --volumes
docker image rm foo
",
    );

    test
      .answer(
        "docker compose --profile * config --images",
        "echo foo; echo postgres:17",
      )
      .args(arguments)
      .commands(&commands)
      .stdout(&stdout)
      .success();
  }

  case(
    Test::new().running(),
    ["uninstall", "--yes"],
    "\
docker compose ps --quiet --status running lab
docker compose exec -T lab lab backup
",
  );

  case(
    Test::new().answer("docker volume ls", "echo foo"),
    ["uninstall", "--yes"],
    "\
docker compose ps --quiet --status running lab
docker volume ls --quiet --filter name=lab-server_postgres
docker compose up --detach --quiet-pull --wait postgres
docker compose --progress quiet run --rm --no-deps -T lab lab backup
",
  );

  case(
    Test::new(),
    ["uninstall", "--yes"],
    "\
docker compose ps --quiet --status running lab
docker volume ls --quiet --filter name=lab-server_postgres
",
  );

  case(Test::new(), ["uninstall", "--no-backup", "--yes"], "");
}

#[test]
fn unfinished_update() {
  let test = Test::new()
    .args(["uninstall", "--no-backup", "--yes"])
    .interrupted(true, false);

  let stdout = format!(
    "Lab is gone. To install it again, run `./lab start`. To delete your backups too, delete {}.\n",
    test.directory().display(),
  );

  let test = test.stdout(&stdout).success();

  assert_eq!(test.read("compose.yaml"), "old");
  assert!(!test.directory().join("update.json").exists());
}
