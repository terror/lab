use {
  super::*,
  objc2::{
    DefinedClass, MainThreadOnly, define_class,
    runtime::{NSObject, ProtocolObject},
  },
  objc2_core_location::{CLAuthorizationStatus, CLLocationManager, CLLocationManagerDelegate},
  objc2_foundation::{NSArray, NSError},
  std::cell::RefCell,
  tauri::async_runtime::{Sender, channel},
};

thread_local! {
  static REQUEST: RefCell<Option<Request>> = const { RefCell::new(None) };
}

define_class!(
  #[unsafe(super(NSObject))]
  #[thread_kind = MainThreadOnly]
  #[name = "LabLocationDelegate"]
  #[ivars = Sender<Option<Position>>]
  struct Delegate;

  unsafe impl NSObjectProtocol for Delegate {}

  unsafe impl CLLocationManagerDelegate for Delegate {
    #[unsafe(method(locationManager:didFailWithError:))]
    fn fail(&self, _manager: &CLLocationManager, error: &NSError) {
      eprintln!("error: failed to find the location: {error}");

      self.answer(None);
    }

    #[unsafe(method(locationManager:didUpdateLocations:))]
    fn find(&self, _manager: &CLLocationManager, locations: &NSArray<CLLocation>) {
      self.answer(locations.lastObject().map(|location| Position::from(&*location)));
    }

    #[unsafe(method(locationManagerDidChangeAuthorization:))]
    fn permit(&self, manager: &CLLocationManager) {
      match allowed(unsafe { manager.authorizationStatus() }) {
        None => unsafe { manager.requestWhenInUseAuthorization() },
        Some(false) => self.answer(None),
        Some(true) => unsafe { manager.requestLocation() },
      }
    }
  }
);

impl Delegate {
  fn answer(&self, position: Option<Position>) {
    let _ = self.ivars().try_send(position);
  }

  fn new(main_thread: MainThreadMarker, sender: Sender<Option<Position>>) -> Retained<Self> {
    let this = Self::alloc(main_thread).set_ivars(sender);

    unsafe { msg_send![super(this), init] }
  }
}

struct Request {
  _delegate: Retained<Delegate>,
  _manager: Retained<CLLocationManager>,
}

impl Request {
  fn new(main_thread: MainThreadMarker, sender: Sender<Option<Position>>) -> Self {
    let delegate = Delegate::new(main_thread, sender);

    let manager = unsafe { CLLocationManager::new() };

    unsafe { manager.setDelegate(Some(ProtocolObject::from_ref(&*delegate))) };

    Self {
      _delegate: delegate,
      _manager: manager,
    }
  }
}

fn allowed(status: CLAuthorizationStatus) -> Option<bool> {
  match status {
    CLAuthorizationStatus::AuthorizedAlways | CLAuthorizationStatus::AuthorizedWhenInUse => {
      Some(true)
    }
    CLAuthorizationStatus::NotDetermined => None,
    _ => Some(false),
  }
}

#[tauri::command]
pub(crate) async fn locate(app: AppHandle) -> Option<Position> {
  let (sender, mut receiver) = channel(1);

  app
    .run_on_main_thread(move || {
      if let Some(main_thread) = MainThreadMarker::new() {
        REQUEST.set(Some(Request::new(main_thread, sender)));
      }
    })
    .ok()?;

  receiver.recv().await.flatten()
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn allowed_statuses() {
    #[track_caller]
    fn case(status: CLAuthorizationStatus, expected: Option<bool>) {
      assert_eq!(allowed(status), expected);
    }

    case(CLAuthorizationStatus::AuthorizedAlways, Some(true));
    case(CLAuthorizationStatus::AuthorizedWhenInUse, Some(true));
    case(CLAuthorizationStatus::Denied, Some(false));
    case(CLAuthorizationStatus::NotDetermined, None);
    case(CLAuthorizationStatus::Restricted, Some(false));
  }
}
