use super::*;

#[test]
fn failure_starts_lab_again() {
  Test::new()
    .answer(
      "docker compose --progress quiet run --rm --no-deps -T lab lab restore",
      "exit 1",
    )
    .args(["restore", "2026-01-02T03-04-05.678Z"])
    .backup("2026-01-02T03-04-05.678Z")
    .stderr(
      "\
error: Could not restore 2026-01-02T03-04-05.678Z
  `docker compose --progress quiet run --rm --no-deps -T lab lab restore 2026-01-02T03-04-05.678Z` failed: exit status: 1
",
    )
    .stdout(
      "\
Backing up what you have now, then going back to 2026-01-02T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .failure();
}

#[test]
fn failure_to_start_hides_nothing() {
  Test::new()
    .answer(
      "docker compose --progress quiet run --rm --no-deps -T lab lab restore",
      "exit 1",
    )
    .answer(
      "docker compose up --detach --quiet-pull --remove-orphans",
      "exit 1",
    )
    .args(["restore", "2026-01-02T03-04-05.678Z"])
    .backup("2026-01-02T03-04-05.678Z")
    .stderr(
      "
error: Could not restore 2026-01-02T03-04-05.678Z
  `docker compose --progress quiet run --rm --no-deps -T lab lab restore 2026-01-02T03-04-05.678Z` failed: exit status: 1
error: Lab did not start. The end of its log is above.
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
",
    )
    .stdout(
      "Backing up what you have now, then going back to 2026-01-02T03-04-05.678Z. This can take a few minutes.\n",
    )
    .failure();
}

#[test]
fn missing() {
  Test::new()
    .args(["restore", "2026-01-02T03-04-05.678Z"])
    .stderr("error: There is no backup named 2026-01-02T03-04-05.678Z\n")
    .failure();
}

#[test]
fn success() {
  Test::new()
    .args(["restore", "2026-01-02T03-04-05.678Z"])
    .backup("2026-01-02T03-04-05.678Z")
    .commands(
      "\
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker compose --progress quiet rm --stop --force lab
docker compose up --detach --quiet-pull --wait postgres
docker compose --progress quiet run --rm --no-deps -T lab lab restore 2026-01-02T03-04-05.678Z
docker compose up --detach --quiet-pull --remove-orphans --wait lab
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} 
docker compose logs --no-log-prefix --since  lab
",
    )
    .stdout(
      "\
Backing up what you have now, then going back to 2026-01-02T03-04-05.678Z. This can take a few minutes.
Lab is running at http://localhost:3000
",
    )
    .success();
}
