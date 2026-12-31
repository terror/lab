use super::*;

#[test]
fn success() {
  Test::new()
    .args(["restart"])
    .commands(
      "\
docker ps --format {{.Names}} --filter label=com.docker.compose.project=lab-server --filter label=com.docker.compose.oneoff=True
docker compose --profile * down
docker compose up --detach --quiet-pull --remove-orphans --wait lab
docker compose ps --quiet lab
docker inspect --format {{.State.StartedAt}} 
docker compose logs --no-log-prefix --since  lab
",
    )
    .stdout("Lab is running at http://localhost:3000\n")
    .success();
}
