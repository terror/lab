use super::*;

#[test]
fn change() {
  Test::new()
    .args(["address", "https://foo.example/"])
    .settings("LAB_PORT=1\nLAB_VERSION=foo\nLAB_ORIGIN=https://foo.example\n")
    .stdout("Lab is running at https://foo.example\n")
    .success();
}

#[test]
fn invalid() {
  Test::new()
    .args(["address", "foo"])
    .stderr(
      "\
error: invalid value 'foo' for '[URL]': Pass the whole address, such as https://lab.example.com

For more information, try '--help'.
",
    )
    .status(2);
}

#[test]
fn show() {
  Test::new()
    .args(["address"])
    .stdout("People open Lab at http://localhost:3000\n")
    .success();
}
