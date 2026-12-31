use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Provider {
  pub(crate) configured: bool,
  pub(crate) fields: Vec<Field>,
  pub(crate) id: String,
  pub(crate) kind_label: String,
  pub(crate) name: String,
}

impl Provider {
  pub(crate) fn connect(&self, api: &Api, mut settings: BTreeMap<&str, String>) -> Result {
    let key = settings.remove("apiKey");

    let mut body = json!({ "method": "api_key", "settings": settings });

    if let Some(key) = key {
      body["apiKey"] = key.into();
    }

    api.put(&format!("providers/{}", self.id), &body)?;

    println!("Connected {}", self.name)
  }

  pub(crate) fn disconnect(&self, api: &Api) -> Result {
    api.delete(&format!("providers/{}", self.id))?;

    println!("Disconnected {}", self.name)
  }

  pub(crate) fn find(api: &Api, id: &str) -> Result<Self> {
    Self::list(api)?
      .into_iter()
      .find(|provider| provider.id == id)
      .context(error::ProviderMissing { id })
  }

  pub(crate) fn list(api: &Api) -> Result<Vec<Self>> {
    #[derive(Deserialize)]
    struct Providers {
      providers: Vec<Provider>,
    }

    Ok(api.get::<Providers>("providers", &[])?.providers)
  }
}
