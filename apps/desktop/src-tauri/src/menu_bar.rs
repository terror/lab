use super::*;

pub(crate) struct MenuBar {
  statuses: mpsc::Sender<Status>,
  tray: TrayIcon,
}

impl MenuBar {
  pub(crate) fn new(app: &AppHandle) -> tauri::Result<Self> {
    let (frame, _) = Status::default().frame(0);

    let tray = TrayIconBuilder::new()
      .icon_templated(frame.image())
      .tooltip(frame.tooltip())
      .menu(&chat_menu(app, &[], &[])?)
      .build(app)?;

    let (statuses, receiver) = mpsc::channel();

    thread::spawn({
      let tray = tray.clone();

      move || {
        play(&receiver, |frame| {
          if let Err(error) = draw(&tray, frame) {
            eprintln!("error: failed to draw the menu bar icon: {error}");
          }
        });
      }
    });

    Ok(Self { statuses, tray })
  }
}

fn chat_menu(app: &AppHandle, running: &[Chat], waiting: &[Chat]) -> tauri::Result<Menu<Wry>> {
  Entry::list(running, waiting)
    .into_iter()
    .try_fold(MenuBuilder::new(app), |menu, entry| {
      Ok::<_, tauri::Error>(match entry {
        Entry::Chat { id, label } => menu.text(id, label),
        Entry::Command(command) => menu.item(&command.item(app)?),
        Entry::Heading(heading) => {
          menu.item(&MenuItemBuilder::new(heading).enabled(false).build(app)?)
        }
        Entry::Separator => menu.separator(),
      })
    })?
    .build()
}

fn draw(tray: &TrayIcon, frame: Frame) -> tauri::Result<()> {
  tray.set_icon_templated(Some(frame.image()))?;
  tray.set_tooltip(Some(frame.tooltip()))
}

fn play(statuses: &mpsc::Receiver<Status>, draw: impl Fn(Frame)) {
  let mut status = Status::default();
  let mut step = 0;

  loop {
    let (frame, wait) = status.frame(step);

    draw(frame);

    let next = match wait {
      Some(wait) => statuses.recv_timeout(wait),
      None => statuses.recv().map_err(RecvTimeoutError::from),
    };

    match next {
      Ok(next) => {
        status = next;
        step = 0;
      }
      Err(RecvTimeoutError::Disconnected) => return,
      Err(RecvTimeoutError::Timeout) => step += 1,
    }
  }
}

#[tauri::command]
pub(crate) fn show_activity(
  activity: Activity,
  finished: bool,
  menu_bar: State<'_, MenuBar>,
  moving: bool,
) {
  let status = Status {
    activity,
    finished,
    moving,
  };

  if let Err(error) = menu_bar.statuses.send(status) {
    eprintln!("error: failed to update the menu bar icon: {error}");
  }
}

#[tauri::command]
pub(crate) fn show_chats(
  app: AppHandle,
  menu_bar: State<'_, MenuBar>,
  running: Vec<Chat>,
  waiting: Vec<Chat>,
) -> tauri::Result<()> {
  menu_bar
    .tray
    .set_menu(Some(chat_menu(&app, &running, &waiting)?))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn play_follows_statuses() {
    let (statuses, receiver) = mpsc::channel();
    let (frames, drawn) = mpsc::channel();

    let thread = thread::spawn(move || play(&receiver, |frame| frames.send(frame).unwrap()));

    assert_eq!(drawn.recv().unwrap(), Frame::Idle);

    statuses
      .send(Status {
        activity: Activity::Running,
        finished: false,
        moving: true,
      })
      .unwrap();

    assert_eq!(drawn.recv().unwrap(), Frame::Working(0));
    assert_eq!(drawn.recv().unwrap(), Frame::Working(1));

    drop(statuses);

    thread.join().unwrap();
  }
}
