use super::*;

#[test]
fn disk_full() {
  #[track_caller]
  fn case(folder: &str, disk: &str, inside: &str) {
    Test::new()
      .answer("df", disk)
      .answer("docker compose exec -T lab df -Pk /data", inside)
      .answer("docker info", &format!("echo {folder}"))
      .args(["status"])
      .stderr(
        "\
error: The disk is full. Free up some space, then run `./lab restart`.
  Lab is not running. Start it with `./lab start`.
",
      )
      .failure();
  }

  const FREE: &str = "echo foo 10 1 999999999 1% /";

  const FULL: &str = "echo foo 10 9 1 90% /";

  case("/foo", FULL, FREE);
  case("/foo", FREE, FULL);
  case(
    "/",
    &format!("case \"$*\" in *' /') {FULL} ;; *) {FREE} ;; esac"),
    FREE,
  );
}

#[test]
fn docker() {
  #[track_caller]
  fn case(script: &str, expected: &str) {
    Test::new()
      .answer("docker info", script)
      .args(["status"])
      .stderr(&format!("error: {expected}\n"))
      .failure();
  }

  case("exit 1", "Docker is not running. Start it and try again.");
  case(
    "echo Permission denied >&2; exit 1",
    "You don’t have permission to use Docker. Run `sudo usermod -aG docker $USER`, then sign out of this computer and in again.",
  );
}

#[test]
fn settings_missing() {
  let test = Test::new();

  let settings = test.directory().join(".env");

  fs::rename(&settings, test.directory().join("foo")).unwrap();

  let test = test
    .answer("docker info", "mv foo .env")
    .args(["start"])
    .stderr(&format!(
      "error: {} is missing. It holds Lab’s settings and secrets, so put it back from a copy, such as the one you keep with your backups.\n",
      settings.display(),
    ))
    .failure();

  assert!(!test.directory().join("foo").exists());
}
