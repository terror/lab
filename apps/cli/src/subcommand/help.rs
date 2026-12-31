use super::*;

pub(crate) fn run() -> Result {
  print!(
    "{}",
    Help::new(&Operations::served().unwrap_or_else(Operations::load))
  )
}
