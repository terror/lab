use super::*;

#[test]
fn on_and_off() {
  let test = Test::new()
    .answer(
      "docker compose exec -T lab lab providers connect speech",
      "cat > input",
    )
    .args(["dictation"])
    .settings("LAB_ORIGIN=http://localhost:3000\nLAB_VERSION=foo\nCOMPOSE_PROFILES=speech\n")
    .stdout(
      "\
Getting dictation ready. The first time, this downloads about 800 MB.
Lab is running at http://localhost:3000
What people dictate is now written down here
",
    )
    .success();

  assert_eq!(test.read("input"), "http://speech:5092\n\n\n");

  test
    .args(["dictation", "off"])
    .settings("LAB_ORIGIN=http://localhost:3000\nLAB_VERSION=foo\nCOMPOSE_PROFILES=\n")
    .success();
}
