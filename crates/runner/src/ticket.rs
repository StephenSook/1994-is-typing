//! Who sits behind a socket. AWS only lets the socket in. `functions/shared/src/ticket.ts` signs, and this reads.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use sha2::Sha256;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sees {
    Everything,
    NoScreen,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Ticket {
    pub session: String,
    /// The rights of this person had this number. The machine reads for the session, and closes the line when the number is another one.
    pub rights_version: u32,
    pub sees: Sees,
    /// Milliseconds since 1970. The socket closes then.
    pub until: u64,
}

fn unhex(text: &str) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(2) || !text.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok()).collect()
}

/// None for anything that this Gatekeeper did not sign for this machine, and for a ticket that is over.
pub fn open(ticket: &str, key: &str, now: u64) -> Option<Ticket> {
    let (body, mark) = ticket.split_once('.').filter(|_| ticket.len() <= 2048)?;
    let mut sum = Hmac::<Sha256>::new_from_slice(&unhex(key).filter(|k| k.len() == 32)?).ok()?;
    sum.update(body.as_bytes());
    sum.verify_slice(&unhex(mark)?).ok()?;
    let ticket: Ticket = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(body).ok()?).ok()?;
    (now < ticket.until).then_some(ticket)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Signed by ticket.ts: `functions/shared/test/shop.test.ts` holds the same text.
    const SIGNED: &str = "eyJzZXNzaW9uIjoicyIsInJpZ2h0c1ZlcnNpb24iOjEsInNlZXMiOiJldmVyeXRoaW5nIiwidW50aWwiOjF9.55191889d06717da50254c2c0d6a61a8794d4ea91f45eb05d339761431de5816";
    const KEY: &str = "0000000000000000000000000000000000000000000000000000000000000000";

    #[test]
    fn a_ticket_of_the_gatekeeper_opens_until_it_is_over() {
        assert_eq!(open(SIGNED, KEY, 0), Some(Ticket { session: "s".into(), rights_version: 1, sees: Sees::Everything, until: 1 }));
        assert_eq!(open(SIGNED, KEY, 1), None);
    }

    #[test]
    fn nothing_else_opens() {
        let (body, mark) = SIGNED.split_once('.').unwrap();
        let owner = URL_SAFE_NO_PAD.encode(r#"{"session":"s","rightsVersion":2,"sees":"everything","until":1}"#);
        for bad in [
            "",
            ".",
            body,
            &format!("{body}."),
            &format!("{body}.{}", &mark[..62]),
            &format!("{owner}.{mark}"),
            &format!("{body}.{}", "0".repeat(64)),
            &format!("{SIGNED}zz"),
        ] {
            assert_eq!(open(bad, KEY, 0), None, "{bad}");
        }
        assert_eq!(open(SIGNED, &"01".repeat(32), 0), None, "the key of another machine");
        assert_eq!(open(SIGNED, "", 0), None, "no key at all");
    }
}
