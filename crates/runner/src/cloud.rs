//! Everything outside this machine: the database, the Gatekeeper, the checker and the store. It holds no key of AWS.

use crate::book::MOST_BYTES;
use serde::Deserialize;
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// What a machine gets at its start (`functions/shared/src/shop.ts`).
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Orders {
    pub shop_id: String,
    pub fence: u32,
    pub secret: String,
    pub reservation_id: String,
    pub ticket_key: String,
    pub backend: String,
    pub publishable_key: String,
    pub gate: String,
    pub checker: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fail {
    /// An answer. The word is one of ours, like `not_held`.
    Said(u16, String),
    /// No answer, or a part of one. What we asked for can have happened.
    Silent,
}
impl Fail {
    /// Asking again can help.
    fn passing(&self) -> bool {
        matches!(self, Self::Silent | Self::Said(408 | 429 | 500..=599, _))
    }
    /// Another machine or runner has the shop now, or this try is over.
    pub fn not_ours(&self) -> bool {
        matches!(self, Self::Said(_, word) if word == "not_held") || self.shop_gone()
    }
    /// This whole machine is not wanted any more.
    pub fn shop_gone(&self) -> bool {
        matches!(self, Self::Said(403 | 410, _))
    }
}

pub trait Cloud {
    /// One function of the database, with the shop, the fence, the secret and the runner in front.
    fn ask(&self, name: &str, args: Value) -> Result<Value, Fail>;
    fn read(&self, object: &str) -> Result<Vec<u8>, Fail>;
    /// Stores a copy under its hash. One that is there already is no failure: the checker counts its hash.
    fn write(&self, sha: &str, copy: &[u8]) -> Result<(), Fail>;
    fn check(&self, body: Value) -> Result<Value, Fail>;
}

/// Asks until there is an answer. Each call of ours may come twice: the database gives the same answer again.
pub fn again<T>(longest: Duration, mut ask: impl FnMut() -> Result<T, Fail>) -> Result<T, Fail> {
    let until = Instant::now() + longest;
    let mut rest = Duration::from_millis(200);
    loop {
        match ask() {
            Err(e) if e.passing() && Instant::now() + rest < until => std::thread::sleep(rest),
            end => return end,
        }
        rest = (rest * 2).min(Duration::from_secs(5));
    }
}

#[derive(Clone)]
pub struct Https {
    orders: Orders,
    runner: u32,
    web: ureq::Agent,
}

impl Https {
    pub fn new(orders: Orders, runner: u32) -> Self {
        let web = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(75)))
            .max_redirects(0)
            .build();
        Self { orders, runner, web: web.into() }
    }

    /// Who asks, in the words of our own Lambdas.
    fn with_me(&self, mut body: Value) -> Value {
        body["shopId"] = json!(self.orders.shop_id);
        body["fence"] = json!(self.orders.fence);
        body["secret"] = json!(self.orders.secret);
        body["runner"] = json!(self.runner);
        body
    }

    fn post(&self, url: &str, body: &Value) -> Result<Value, Fail> {
        let sent = self
            .web
            .post(url)
            .header("content-type", "application/json")
            .header("apikey", &self.orders.publishable_key)
            .send(body.to_string());
        let (status, bytes) = heard(sent)?;
        let said = serde_json::from_slice::<Value>(&bytes);
        if status == 200 {
            return said.map_err(|_| Fail::Silent);
        }
        // Only a word of ours goes on. The text of a strange error can hold a value of a customer.
        let said = said.unwrap_or_default();
        let word = said["details"]
            .as_str()
            .or(said["error"].as_str())
            .filter(|w| w.len() <= 40 && w.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_'));
        Err(Fail::Said(status, word.unwrap_or("refused").into()))
    }
}

fn heard(answer: Result<ureq::http::Response<ureq::Body>, ureq::Error>) -> Result<(u16, Vec<u8>), Fail> {
    let mut answer = answer.map_err(|_| Fail::Silent)?;
    let bytes = answer.body_mut().with_config().limit(MOST_BYTES as u64 + 64 * 1024).read_to_vec().map_err(|_| Fail::Silent)?;
    Ok((answer.status().as_u16(), bytes))
}

impl Cloud for Https {
    fn ask(&self, name: &str, mut args: Value) -> Result<Value, Fail> {
        args["shop_id"] = json!(self.orders.shop_id);
        args["fence"] = json!(self.orders.fence);
        args["secret"] = json!(self.orders.secret);
        args["runner"] = json!(self.runner);
        self.post(&format!("{}/rest/rpc/{name}", self.orders.backend.trim_end_matches('/')), &args)
    }

    fn read(&self, object: &str) -> Result<Vec<u8>, Fail> {
        let place = self.post(&format!("{}/copy", self.orders.gate), &self.with_me(json!({ "read": object })))?;
        match heard(self.web.get(place["url"].as_str().ok_or(Fail::Silent)?).call())? {
            (200, bytes) => Ok(bytes),
            (status, _) => Err(Fail::Said(status, "no_object".into())),
        }
    }

    fn write(&self, sha: &str, copy: &[u8]) -> Result<(), Fail> {
        let place = self.post(&format!("{}/copy", self.orders.gate), &self.with_me(json!({ "write": sha })))?;
        let mut put = self.web.put(place["url"].as_str().ok_or(Fail::Silent)?);
        for (name, value) in place["headers"].as_object().into_iter().flatten() {
            put = put.header(name, value.as_str().unwrap_or_default());
        }
        match heard(put.send(copy))? {
            (200 | 412, _) => Ok(()),
            (status, _) => Err(Fail::Said(status, "not_stored".into())),
        }
    }

    fn check(&self, body: Value) -> Result<Value, Fail> {
        self.post(&format!("{}/", self.orders.checker), &self.with_me(body))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_lost_answer_is_asked_again() {
        let count = |fail: Fail| {
            let mut n = 0;
            let got = again(Duration::from_millis(700), || {
                n += 1;
                if n == 3 { Ok(()) } else { Err(fail.clone()) }
            });
            (n, got.is_ok())
        };
        assert_eq!(count(Fail::Silent), (3, true));
        assert_eq!(count(Fail::Said(503, "refused".into())), (3, true));
        assert_eq!(count(Fail::Said(409, "not_held".into())), (1, false));
        assert_eq!(again(Duration::from_millis(1), || Err::<(), _>(Fail::Silent)), Err(Fail::Silent), "not for ever");
    }
}
