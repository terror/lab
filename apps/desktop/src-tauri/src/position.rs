use super::*;

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Position {
  pub(crate) accuracy: f64,
  pub(crate) latitude: f64,
  pub(crate) longitude: f64,
}

impl From<&CLLocation> for Position {
  fn from(location: &CLLocation) -> Self {
    let coordinate = unsafe { location.coordinate() };

    Self {
      accuracy: unsafe { location.horizontalAccuracy() },
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
    }
  }
}

#[cfg(test)]
mod tests {
  use {super::*, objc2::AnyThread};

  #[test]
  fn from_location() {
    let location = unsafe { CLLocation::initWithLatitude_longitude(CLLocation::alloc(), 1.0, 2.0) };

    assert_eq!(
      Position::from(&*location),
      Position {
        accuracy: 0.0,
        latitude: 1.0,
        longitude: 2.0,
      },
    );
  }
}
