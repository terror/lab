use super::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Frame {
  Done,
  Idle,
  Waiting,
  Working(usize),
}

impl Frame {
  const BADGE: (usize, usize) = (16, 3);

  const BADGE_SIZE: usize = 4;

  const BUBBLE: usize = 2;

  const BUBBLES: [(usize, usize); 4] = [(10, 10), (10, 7), (10, 1), (13, 0)];

  const FLASK: [&str; 14] = [
    "    ######    ",
    "    #....#    ",
    "     #..#     ",
    "     #..#     ",
    "     #..#     ",
    "     #..#     ",
    "   ##....##   ",
    "   #......#   ",
    "  #........#  ",
    "  #........#  ",
    "##..........##",
    "##..........##",
    "  #........#  ",
    "  ##########  ",
  ];

  const LIQUID: usize = 9;

  const MARGIN: usize = 4;

  const SCALE: usize = 2;

  const SIZE: usize = 22;

  fn badge(self, x: usize, y: usize) -> bool {
    self == Self::Waiting && square(Self::BADGE, Self::BADGE_SIZE, (x, y))
  }

  fn bubble(self, x: usize, y: usize) -> bool {
    let Self::Working(step) = self else {
      return false;
    };

    square(
      Self::BUBBLES[step % Self::BUBBLES.len()],
      Self::BUBBLE,
      (x, y),
    )
  }

  fn filled(self, x: usize, y: usize) -> bool {
    self.badge(x, y) || self.bubble(x, y) || self.flask(x, y)
  }

  fn flask(self, x: usize, y: usize) -> bool {
    let (Some(x), Some(y)) = (x.checked_sub(Self::MARGIN), y.checked_sub(Self::MARGIN)) else {
      return false;
    };

    match Self::FLASK.get(y).and_then(|row| row.as_bytes().get(x)) {
      Some(b'#') => true,
      Some(b'.') => match self {
        Self::Done => true,
        Self::Idle | Self::Waiting => false,
        Self::Working(_) => y >= Self::LIQUID,
      },
      _ => false,
    }
  }

  pub(crate) fn image(self) -> Image<'static> {
    let size = Self::SIZE * Self::SCALE;

    let rgba = (0..size * size)
      .flat_map(|pixel| {
        let filled = self.filled(pixel % size / Self::SCALE, pixel / size / Self::SCALE);

        [0, 0, 0, if filled { u8::MAX } else { 0 }]
      })
      .collect::<Vec<u8>>();

    let size = u32::try_from(size).unwrap();

    Image::new_owned(rgba, size, size)
  }

  pub(crate) fn tooltip(self) -> &'static str {
    match self {
      Self::Done => "Lab is done",
      Self::Idle => "Lab",
      Self::Waiting => "Lab needs you",
      Self::Working(_) => "Lab is working",
    }
  }
}

fn square((left, top): (usize, usize), size: usize, (x, y): (usize, usize)) -> bool {
  (left..left + size).contains(&x) && (top..top + size).contains(&y)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn images() {
    #[track_caller]
    fn case(frame: Frame, expected: &[&str]) {
      let image = frame.image();

      let width = Frame::SIZE * Frame::SCALE;

      let rows = image
        .rgba()
        .chunks(width * 4)
        .step_by(Frame::SCALE)
        .map(|row| {
          row
            .chunks(4)
            .step_by(Frame::SCALE)
            .map(|pixel| if pixel == [0, 0, 0, 255] { '#' } else { '.' })
            .collect::<String>()
        })
        .collect::<Vec<String>>();

      assert_eq!(rows, expected);
    }

    case(
      Frame::Done,
      &[
        "......................",
        "......................",
        "......................",
        "......................",
        "........######........",
        "........######........",
        ".........####.........",
        ".........####.........",
        ".........####.........",
        ".........####.........",
        ".......########.......",
        ".......########.......",
        "......##########......",
        "......##########......",
        "....##############....",
        "....##############....",
        "......##########......",
        "......##########......",
        "......................",
        "......................",
        "......................",
        "......................",
      ],
    );
    case(
      Frame::Idle,
      &[
        "......................",
        "......................",
        "......................",
        "......................",
        "........######........",
        "........#....#........",
        ".........#..#.........",
        ".........#..#.........",
        ".........#..#.........",
        ".........#..#.........",
        ".......##....##.......",
        ".......#......#.......",
        "......#........#......",
        "......#........#......",
        "....##..........##....",
        "....##..........##....",
        "......#........#......",
        "......##########......",
        "......................",
        "......................",
        "......................",
        "......................",
      ],
    );
    case(
      Frame::Waiting,
      &[
        "......................",
        "......................",
        "......................",
        "................####..",
        "........######..####..",
        "........#....#..####..",
        ".........#..#...####..",
        ".........#..#.........",
        ".........#..#.........",
        ".........#..#.........",
        ".......##....##.......",
        ".......#......#.......",
        "......#........#......",
        "......#........#......",
        "....##..........##....",
        "....##..........##....",
        "......#........#......",
        "......##########......",
        "......................",
        "......................",
        "......................",
        "......................",
      ],
    );
    case(
      Frame::Working(6),
      &[
        "......................",
        "..........##..........",
        "..........##..........",
        "......................",
        "........######........",
        "........#....#........",
        ".........#..#.........",
        ".........#..#.........",
        ".........#..#.........",
        ".........#..#.........",
        ".......##....##.......",
        ".......#......#.......",
        "......#........#......",
        "......##########......",
        "....##############....",
        "....##############....",
        "......##########......",
        "......##########......",
        "......................",
        "......................",
        "......................",
        "......................",
      ],
    );
  }
}
