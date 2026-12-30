use {super::*, objc2_user_notifications::UNAuthorizationStatus};

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Permission {
  Default,
  Denied,
  Granted,
}

impl From<UNAuthorizationStatus> for Permission {
  fn from(status: UNAuthorizationStatus) -> Self {
    match status {
      UNAuthorizationStatus::Authorized | UNAuthorizationStatus::Provisional => Self::Granted,
      UNAuthorizationStatus::NotDetermined => Self::Default,
      _ => Self::Denied,
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_status() {
    #[track_caller]
    fn case(status: UNAuthorizationStatus, expected: &str) {
      assert_eq!(
        serde_json::to_value(Permission::from(status)).unwrap(),
        expected
      );
    }

    case(UNAuthorizationStatus::Authorized, "granted");
    case(UNAuthorizationStatus::Denied, "denied");
    case(UNAuthorizationStatus::NotDetermined, "default");
    case(UNAuthorizationStatus::Provisional, "granted");
  }
}
