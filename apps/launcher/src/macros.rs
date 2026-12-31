macro_rules! print {
  ($($arg:tt)*) => {
    $crate::macros::stdout(format_args!($($arg)*))
  }
}

macro_rules! println {
  ($($arg:tt)*) => {
    $crate::macros::stdout(format_args!("{}\n", format_args!($($arg)*)))
  }
}

pub(crate) fn stdout(arguments: std::fmt::Arguments) -> crate::Result {
  use {crate::error, snafu::ResultExt, std::io::Write};

  let mut stdout = std::io::stdout().lock();

  match stdout.write_fmt(arguments).and_then(|()| stdout.flush()) {
    Err(err) if err.kind() == std::io::ErrorKind::BrokenPipe => Ok(()),
    result => result.context(error::Stdout),
  }
}
