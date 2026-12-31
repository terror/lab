use super::*;

#[test]
fn passes_everything_on() {
  Test::new()
    .args(["foo", "--bar", "baz bob", "--help"])
    .commands(
      "\
docker compose ps --quiet --status running lab
docker compose exec -T lab lab foo --bar baz bob --help
",
    )
    .running()
    .success();
}

#[test]
fn stopped() {
  #[track_caller]
  fn case(name: &str, command: &str) {
    Test::new()
      .args([name])
      .commands(&format!(
        "docker compose ps --quiet --status running lab\n{command}"
      ))
      .stderr("error: Lab is not running. Start it with `./lab start`.\n")
      .failure();
  }

  case(
    "doctor",
    "docker compose logs --no-log-prefix --tail 20 lab\n",
  );
  case("foo", "");
}

#[test]
fn stopped_backups() {
  Test::new()
    .args(["backups"])
    .commands(
      "\
docker compose ps --quiet --status running lab
docker compose --progress quiet run --rm --no-deps -T lab lab backups
",
    )
    .success();
}
