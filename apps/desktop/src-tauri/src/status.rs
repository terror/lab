use super::*;

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Status {
  pub(crate) activity: Activity,
  pub(crate) finished: bool,
  pub(crate) moving: bool,
}

impl Status {
  const DONE: Duration = Duration::from_secs(4);

  const FAST: Duration = Duration::from_millis(400);

  const LIVELY: usize = 12;

  const SLOW: Duration = Duration::from_millis(1200);

  pub(crate) fn frame(self, step: usize) -> (Frame, Option<Duration>) {
    match self.activity {
      Activity::Waiting => (Frame::Waiting, None),
      Activity::Idle | Activity::Running if self.finished && step == 0 => {
        (Frame::Done, Some(Self::DONE))
      }
      Activity::Idle => (Frame::Idle, None),
      Activity::Running if self.moving => {
        let wait = if step < Self::LIVELY {
          Self::FAST
        } else {
          Self::SLOW
        };

        (Frame::Working(step), Some(wait))
      }
      Activity::Running => (Frame::Working(0), None),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn frames() {
    #[track_caller]
    fn case(
      activity: Activity,
      finished: bool,
      moving: bool,
      step: usize,
      expected: (Frame, Option<Duration>),
    ) {
      assert_eq!(
        Status {
          activity,
          finished,
          moving,
        }
        .frame(step),
        expected,
      );
    }

    let done = (Frame::Done, Some(Status::DONE));

    case(Activity::Idle, false, true, 0, (Frame::Idle, None));
    case(Activity::Idle, true, true, 0, done);
    case(Activity::Idle, true, true, 1, (Frame::Idle, None));
    case(Activity::Running, true, true, 0, done);
    case(
      Activity::Running,
      false,
      true,
      11,
      (Frame::Working(11), Some(Status::FAST)),
    );
    case(
      Activity::Running,
      false,
      true,
      12,
      (Frame::Working(12), Some(Status::SLOW)),
    );
    case(
      Activity::Running,
      false,
      false,
      0,
      (Frame::Working(0), None),
    );
    case(Activity::Waiting, true, true, 0, (Frame::Waiting, None));
  }
}
