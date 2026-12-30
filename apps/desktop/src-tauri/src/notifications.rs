use {
  super::*,
  block2::RcBlock,
  objc2::{
    AnyThread, DefinedClass, define_class,
    runtime::{NSObject, ProtocolObject},
  },
  objc2_foundation::NSError,
  objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotification,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSettings, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
  },
  std::ptr::NonNull,
  tauri::async_runtime::{Receiver, channel},
};

define_class!(
  #[unsafe(super(NSObject))]
  #[name = "LabNotificationDelegate"]
  #[ivars = AppHandle]
  struct Delegate;

  unsafe impl NSObjectProtocol for Delegate {}

  unsafe impl UNUserNotificationCenterDelegate for Delegate {
    #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
    fn present(
      &self,
      _center: &UNUserNotificationCenter,
      _notification: &UNNotification,
      done: &block2::DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
    ) {
      done.call((UNNotificationPresentationOptions::Banner,));
    }

    #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
    fn receive(
      &self,
      _center: &UNUserNotificationCenter,
      response: &UNNotificationResponse,
      done: &block2::DynBlock<dyn Fn()>,
    ) {
      let tag = response.notification().request().identifier().to_string();

      if let Err(error) = open(self.ivars(), &tag) {
        eprintln!("error: failed to open notification `{tag}`: {error}");
      }

      done.call(());
    }
  }
);

impl Delegate {
  fn new(app: AppHandle) -> Retained<Self> {
    let this = Self::alloc().set_ivars(app);

    unsafe { msg_send![super(this), init] }
  }
}

#[derive(Default)]
pub(crate) struct Opened(Mutex<Page>);

impl Opened {
  fn finish(&self) -> Option<String> {
    match mem::replace(&mut *self.page(), Page::Loaded) {
      Page::Loaded => None,
      Page::Loading { tag } => tag,
    }
  }

  fn page(&self) -> MutexGuard<'_, Page> {
    self.0.lock().unwrap_or_else(PoisonError::into_inner)
  }

  fn receive(&self, tag: &str) -> Option<String> {
    let mut page = self.page();

    if let Page::Loaded = *page {
      return Some(tag.into());
    }

    *page = Page::Loading {
      tag: Some(tag.into()),
    };

    None
  }

  pub(crate) fn start(&self) {
    let mut page = self.page();

    if let Page::Loaded = *page {
      *page = Page::default();
    }
  }
}

enum Page {
  Loaded,
  Loading { tag: Option<String> },
}

impl Default for Page {
  fn default() -> Self {
    Self::Loading { tag: None }
  }
}

pub(crate) fn deliver(window: &WebviewWindow) -> tauri::Result<()> {
  let Some(tag) = window.state::<Opened>().finish() else {
    return Ok(());
  };

  emit(window, "lab:notification", &tag)
}

pub(crate) fn listen(app: &AppHandle) {
  if tauri::is_dev() {
    return;
  }

  let delegate = Delegate::new(app.clone());

  UNUserNotificationCenter::currentNotificationCenter()
    .setDelegate(Some(ProtocolObject::from_ref(&*delegate)));

  mem::forget(delegate);
}

#[tauri::command]
pub(crate) async fn notification_permission() -> Permission {
  if tauri::is_dev() {
    return Permission::Denied;
  }

  settings().recv().await.unwrap_or(Permission::Denied)
}

#[tauri::command]
pub(crate) fn notify(body: &str, tag: &str, title: &str) {
  if tauri::is_dev() {
    return;
  }

  let content = UNMutableNotificationContent::new();

  content.setTitle(&NSString::from_str(title));
  content.setBody(&NSString::from_str(body));

  let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
    &NSString::from_str(tag),
    &content,
    None,
  );

  UNUserNotificationCenter::currentNotificationCenter()
    .addNotificationRequest_withCompletionHandler(&request, None);
}

pub(crate) fn open(app: &AppHandle, tag: &str) -> tauri::Result<()> {
  let Some(window) = app.get_webview_window(WINDOW) else {
    return Ok(());
  };

  show(&window)?;

  let Some(tag) = app.state::<Opened>().receive(tag) else {
    return Ok(());
  };

  emit(&window, "lab:notification", &tag)
}

fn request() -> Receiver<Permission> {
  let (sender, receiver) = channel(1);

  UNUserNotificationCenter::currentNotificationCenter()
    .requestAuthorizationWithOptions_completionHandler(
      UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
      &RcBlock::new(move |allowed: Bool, error: *mut NSError| {
        if let Some(error) = unsafe { error.as_ref() } {
          eprintln!("error: failed to ask for notifications: {error}");
        }

        let _ = sender.try_send(if allowed.as_bool() {
          Permission::Granted
        } else {
          Permission::Denied
        });
      }),
    );

  receiver
}

#[tauri::command]
pub(crate) async fn request_notifications() -> Permission {
  if tauri::is_dev() {
    return Permission::Denied;
  }

  request().recv().await.unwrap_or(Permission::Denied)
}

fn settings() -> Receiver<Permission> {
  let (sender, receiver) = channel(1);

  UNUserNotificationCenter::currentNotificationCenter()
    .getNotificationSettingsWithCompletionHandler(&RcBlock::new(
      move |settings: NonNull<UNNotificationSettings>| {
        let status = unsafe { settings.as_ref() }.authorizationStatus();

        let _ = sender.try_send(status.into());
      },
    ));

  receiver
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn opened_tags_wait_for_the_page() {
    let opened = Opened::default();

    assert_eq!(opened.receive("foo"), None);

    opened.start();

    assert_eq!(opened.finish(), Some("foo".into()));
    assert_eq!(opened.receive("bar"), Some("bar".into()));

    opened.start();

    assert_eq!(opened.receive("baz"), None);
    assert_eq!(opened.finish(), Some("baz".into()));
  }
}
