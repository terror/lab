use {
  super::*,
  block2::RcBlock,
  objc2_app_kit::NSWindowDidExitFullScreenNotification,
  objc2_foundation::{NSNotification, NSNotificationCenter},
  std::ptr::NonNull,
  tauri::Window,
};

#[derive(Default)]
pub(crate) struct Closing(AtomicBool);

impl Closing {
  pub(crate) fn cancel(&self) {
    self.0.store(false, atomic::Ordering::Relaxed);
  }

  fn finish(&self) -> bool {
    self.0.swap(false, atomic::Ordering::Relaxed)
  }

  fn start(&self) {
    self.0.store(true, atomic::Ordering::Relaxed);
  }

  fn started(&self) -> bool {
    self.0.load(atomic::Ordering::Relaxed)
  }
}

pub(crate) fn close(window: &Window) -> tauri::Result<()> {
  let closing = window.state::<Closing>();

  if window.is_fullscreen()? {
    closing.start();
    return window.set_fullscreen(false);
  }

  if closing.started() {
    return Ok(());
  }

  window.hide()
}

pub(crate) fn listen(window: &WebviewWindow) -> tauri::Result<()> {
  let ns_window = unsafe { &*window.ns_window()?.cast::<AnyObject>() };

  let window = window.clone();

  let exited = RcBlock::new(move |_: NonNull<NSNotification>| {
    if window.state::<Closing>().finish()
      && let Err(error) = window.hide()
    {
      eprintln!("error: failed to hide the window: {error}");
    }
  });

  unsafe {
    NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
      Some(NSWindowDidExitFullScreenNotification),
      Some(ns_window),
      None,
      &exited,
    );
  }

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn showing_the_window_cancels_closing_it() {
    let closing = Closing::default();

    assert!(!closing.finish());

    closing.start();

    assert!(closing.started());
    assert!(closing.finish());
    assert!(!closing.finish());

    closing.start();
    closing.cancel();

    assert!(!closing.finish());
  }
}
