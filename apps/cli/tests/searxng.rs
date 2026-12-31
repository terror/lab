use super::*;

#[test]
fn download_failure() {
  Test::new()
    .answer("docker compose --profile searxng pull", "exit 1")
    .args(["searxng"])
    .stderr(
      "\
error: Could not download SearXNG. Try again later.
  `docker compose --profile searxng pull --policy always --quiet searxng` failed: exit status: 1
",
    )
    .failure();
}

#[test]
fn keeps_its_secret() {
  let test = Test::new();

  let settings = "\
LAB_ORIGIN=http://localhost:3000
LAB_PORT=1
LAB_VERSION=foo
SEARXNG_SECRET=bar
COMPOSE_PROFILES=searxng
";

  fs::write(test.directory().join(".env"), settings).unwrap();

  test
    .args(["searxng"])
    .settings(settings)
    .stderr("error: Lab is not running. Start it with `./lab start`.\n")
    .stdout("Lab is running at http://localhost:3000\n")
    .failure();
}
