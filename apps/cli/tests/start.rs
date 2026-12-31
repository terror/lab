use super::*;

#[test]
fn control_characters_are_escaped() {
  Test::new()
    .answer(
      "docker compose logs",
      "printf 'Open this link to set up Lab: foo\\033]0;bar\\007\\n'",
    )
    .args(["start"])
    .stdout(
      "\
Lab is running at http://localhost:3000
Open this link to set up Lab: foo\\u{1b}]0;bar\\u{7}
",
    )
    .success();
}

#[test]
fn extra_failure() {
  let test = Test::new();

  let settings = "\
LAB_ORIGIN=http://localhost:3000
LAB_PORT=1
LAB_VERSION=foo
COMPOSE_PROFILES=searxng,speech
";

  fs::write(test.directory().join(".env"), settings).unwrap();

  test
    .answer("docker compose --profile searxng up", "exit 1")
    .args(["start"])
    .settings(settings)
    .commands(
      "\
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker compose up --detach --quiet-pull --remove-orphans --wait lab
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} 
docker compose logs --no-log-prefix --since  lab
docker compose --profile searxng up --detach --no-deps --quiet-pull --wait searxng
docker compose --profile speech up --detach --no-deps --quiet-pull --wait speech
",
    )
    .stderr(
      "\
warning: SearXNG did not start. Run `./lab start` to try again, or `./lab searxng off` to do without it.
  `docker compose --profile searxng up --detach --no-deps --quiet-pull --wait searxng` failed: exit status: 1
",
    )
    .stdout("Lab is running at http://localhost:3000\n")
    .success();
}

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
  `docker compose up --detach --quiet-pull --remove-orphans --wait lab` failed: exit status: 1
",
    )
    .failure();
}

#[test]
fn leftover() {
  Test::new()
    .answer("docker ps", "echo foo; echo bar")
    .answer("docker wait", "exit 1")
    .args(["start"])
    .commands(
      "\
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker wait foo bar
docker compose up --detach --quiet-pull --remove-orphans --wait lab
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} 
docker compose logs --no-log-prefix --since  lab
",
    )
    .stdout(
      "\
Waiting for a backup or restore that is still running. If it never ends, stop it with `docker stop foo bar`.
Lab is running at http://localhost:3000
",
    )
    .success();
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
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker compose up --detach --quiet-pull --remove-orphans --wait lab
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} foo
docker compose logs --no-log-prefix --since bar lab
",
    )
    .stdout("Lab is running at http://localhost:3000\nOpen this link to set up Lab: bar\n")
    .success();
}
