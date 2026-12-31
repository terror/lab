use super::*;

#[test]
fn stays_stopped_after_docker_restarts() {
  Test::new()
    .args(["stop"])
    .commands(
      "\
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker compose --profile * down
",
    )
    .success();
}
