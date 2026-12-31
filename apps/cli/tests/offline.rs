use super::*;

#[test]
fn backups() {
  Test::new()
    .args(["backups"])
    .stdout("No backups yet\n")
    .success()
    .args(["backups"])
    .backup("2026-01-03T03-04-05.678Z")
    .backup("2026-01-02T03-04-05.678Z")
    .backup("partial-foo")
    .stdout("2026-01-02T03-04-05.678Z\n2026-01-03T03-04-05.678Z\n")
    .success();
}

#[test]
fn not_running() {
  #[track_caller]
  fn case<const N: usize>(arguments: [&str; N]) {
    Test::new()
      .args(arguments)
      .stderr("error: Lab is not running. Start it with `./lab start`.\n")
      .failure();
  }

  case(["ask", "foo"]);
  case(["backup"]);
  case(["people", "link"]);
}

#[test]
fn not_running_doctor() {
  Test::new()
    .args(["doctor"])
    .commands(
      "\
docker compose logs --no-log-prefix --tail 20 lab
docker info --format {{.DockerRootDir}}
docker compose exec -T lab df -Pk /data
",
    )
    .stderr("error: Lab is not running. Start it with `./lab start`.\n")
    .failure();
}
