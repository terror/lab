use {
  super::*,
  block2::RcBlock,
  objc2_app_kit::{
    NSAlert, NSAlertSecondButtonReturn, NSFont, NSFontWeightRegular, NSModalResponse, NSTextView,
    NSWindow,
  },
  objc2_foundation::{NSPoint, NSRect, NSSize},
  similar::TextDiff,
  std::cell::RefCell,
  tauri::{UserAttentionType, async_runtime::Sender},
};

thread_local! {
  static ALERT: RefCell<Option<Retained<NSAlert>>> = const { RefCell::new(None) };
}

#[derive(Debug, PartialEq)]
pub(crate) struct Prompt {
  pub(crate) accept: &'static str,
  pub(crate) body: Option<String>,
  pub(crate) decline: &'static str,
  pub(crate) detail: String,
  pub(crate) title: &'static str,
}

impl Prompt {
  const DIFF_TIME: Duration = Duration::from_secs(2);

  const FONT_SIZE: f64 = 11.0;

  const HEIGHT: f64 = 280.0;

  const SHOWN_BYTES: usize = 5_000_000;

  const WIDTH: f64 = 480.0;

  pub(crate) fn command(folder: &Folder, command: &str) -> Self {
    Self {
      accept: "Run",
      body: Some(Visible(command).to_string()),
      decline: "Don’t Run",
      detail: format!(
        "It runs as you, with your files and accounts, in {}.",
        Visible(folder.root.as_str()),
      ),
      title: "Let Lab run this command?",
    }
  }

  pub(crate) fn dismiss() {
    let Some(alert) = ALERT.take() else {
      return;
    };

    let sheet = alert.window();

    if let Some(parent) = sheet.sheetParent() {
      parent.endSheet(&sheet);
    }
  }

  fn present(&self, window: &WebviewWindow, sender: Sender<bool>) -> tauri::Result<()> {
    let Some(main_thread) = MainThreadMarker::new() else {
      return Ok(());
    };

    window.state::<Closing>().cancel();

    window.show()?;
    window.unminimize()?;
    window.request_user_attention(Some(UserAttentionType::Critical))?;

    let alert = NSAlert::new(main_thread);

    alert.setMessageText(&NSString::from_str(self.title));
    alert.setInformativeText(&NSString::from_str(&self.detail));
    alert.addButtonWithTitle(&NSString::from_str(self.decline));

    alert
      .addButtonWithTitle(&NSString::from_str(self.accept))
      .setKeyEquivalent(ns_string!(""));

    if let Some(body) = &self.body {
      let scroll = NSTextView::scrollableTextView(main_thread);

      scroll.setFrame(NSRect::new(
        NSPoint::ZERO,
        NSSize::new(Self::WIDTH, Self::HEIGHT),
      ));

      if let Some(text) = scroll
        .documentView()
        .and_then(|view| view.downcast::<NSTextView>().ok())
      {
        text.setEditable(false);
        text.setFont(Some(&NSFont::monospacedSystemFontOfSize_weight(
          Self::FONT_SIZE,
          unsafe { NSFontWeightRegular },
        )));
        text.setString(&NSString::from_str(body));
      }

      alert.setAccessoryView(Some(&scroll));
    }

    let parent = unsafe { &*window.ns_window()?.cast::<NSWindow>() };

    alert.beginSheetModalForWindow_completionHandler(
      parent,
      Some(&RcBlock::new(move |response: NSModalResponse| {
        let _ = sender.try_send(response == NSAlertSecondButtonReturn);
      })),
    );

    ALERT.set(Some(alert));

    Ok(())
  }

  pub(crate) fn show(&self, window: &WebviewWindow, sender: Sender<bool>) {
    if let Err(error) = self.present(window, sender.clone()) {
      eprintln!("error: failed to ask before a change: {error}");

      let _ = sender.try_send(false);
    }
  }

  pub(crate) fn trust(folder: &Utf8Path) -> Self {
    Self {
      accept: "Stop Asking",
      body: None,
      decline: "Keep Asking",
      detail: format!(
        "Lab will run commands as you, with your files and accounts, and change files in {} on its own. Anyone signed in to your Lab account could make it do so.",
        Visible(folder.as_str()),
      ),
      title: "Let Lab change this Mac without asking?",
    }
  }

  pub(crate) fn write(
    folder: &Folder,
    path: &str,
    before: Option<&[u8]>,
    content: &[u8],
  ) -> ComputerResult<Self> {
    let target = folder.resolve(path)?;

    let after = str::from_utf8(content).ok();

    let long = content.len().max(before.map_or(0, <[u8]>::len)) > Self::SHOWN_BYTES;

    let body = match (before.map(str::from_utf8), after) {
      _ if long => format!("Too long to show ({} bytes)", content.len()),
      (None, Some(after)) => after.into(),
      (Some(Ok(before)), Some(after)) => TextDiff::configure()
        .timeout(Self::DIFF_TIME)
        .diff_lines(before, after)
        .unified_diff()
        .to_string(),
      _ => format!("Not text ({} bytes)", content.len()),
    };

    let (accept, decline, title) = if before.is_some() {
      ("Change", "Don’t Change", "Let Lab change this file?")
    } else {
      ("Create", "Don’t Create", "Let Lab create this file?")
    };

    Ok(Self {
      accept,
      body: Some(Visible(&body).to_string()),
      decline,
      detail: Visible(target.as_str()).to_string(),
      title,
    })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn commands_are_shown_in_full() {
    let (_tempdir, folder) = folder();

    assert_eq!(
      Prompt::command(&folder, "foo\nbar\u{8}"),
      Prompt {
        accept: "Run",
        body: Some("foo\nbar\\u{8}".into()),
        decline: "Don’t Run",
        detail: format!(
          "It runs as you, with your files and accounts, in {}.",
          folder.root,
        ),
        title: "Let Lab run this command?",
      },
    );
  }

  fn folder() -> (TempDir, Folder) {
    let (tempdir, root) = tempdir();

    let folder = Folder {
      home: root.clone(),
      root,
    };

    (tempdir, folder)
  }

  #[test]
  fn writes_show_what_changes() {
    #[track_caller]
    fn case(before: Option<&[u8]>, after: &[u8], title: &str, body: &str) {
      let (_tempdir, folder) = folder();

      let prompt = Prompt::write(&folder, "foo", before, after).unwrap();

      assert_eq!(prompt.title, title);
      assert_eq!(prompt.body.as_deref(), Some(body));
      assert_eq!(prompt.detail, folder.root.join("foo"));
    }

    case(None, b"bar", "Let Lab create this file?", "bar");

    case(
      Some(b"foo\nbar\n"),
      b"foo\nbaz\n",
      "Let Lab change this file?",
      "@@ -1,2 +1,2 @@\n foo\n-bar\n+baz\n",
    );

    case(
      Some(b"foo"),
      b"\xff",
      "Let Lab change this file?",
      "Not text (1 bytes)",
    );
  }
}
