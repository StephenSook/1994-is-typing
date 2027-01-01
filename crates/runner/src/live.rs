//! The line to a page that is open: the old screen as it changes, and the entries of the shop.
//!
//! After every change of an entry the page gets a whole new picture, one full screen and who holds the keyboard. That is more than it
//! needs, and it can never be half of something. Nobody types here yet: the keyboard belongs to the driver.

use crate::cloud::{Cloud, Fail};
use crate::keyboard::Frame;
use crate::ticket::{self, Sees, Ticket};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::io::ErrorKind;
use std::net::TcpStream;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tungstenite::http::{HeaderValue, StatusCode};
use tungstenite::protocol::WebSocketConfig;
use tungstenite::{Message, WebSocket};

/// A page has one line. A shop with more pages than this has a page in a loop.
const MOST_LINES: usize = 40;
/// The page says `here` every 20 seconds while somebody looks at it. AWS cuts a silent line after 60, and so do we.
const SILENT: Duration = Duration::from_secs(60);
const LOOK: Duration = Duration::from_millis(40);
/// The name that AWS wants to hear back. It has taken the one with the key out of the list.
const PROTOCOL: &str = "lambda-microvms";

#[derive(Default)]
struct Now {
    /// The newest screen, its number, and the letters it is written in.
    screen: Option<(u32, Frame, String)>,
    /// Goes up with every change of an entry.
    changes: u64,
    lines: usize,
    closed: bool,
}

/// What every open line shows. The runner writes it, the lines read it.
#[derive(Default)]
pub struct Show(Mutex<Now>);
impl Show {
    fn now(&self) -> MutexGuard<'_, Now> {
        // A line that fell over while it held this has changed nothing half.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn screen(&self, frame: &Frame, table: &str) {
        let mut now = self.now();
        let number = match &now.screen {
            Some((_, before, letters)) if before == frame && letters == table => return,
            Some((number, ..)) => number + 1,
            None => 1,
        };
        now.screen = Some((number, frame.clone(), table.to_owned()));
    }
    pub fn changed(&self) {
        self.now().changes += 1;
    }
    /// AWS keeps the line of a stopped machine open for another minute, and nothing answers there. So we close it (spike 2b).
    pub fn close(&self, closed: bool) {
        self.now().closed = closed;
    }
}

/// Which shop this machine has, and the key for its tickets.
pub struct Shop<C> {
    pub id: String,
    pub fence: u32,
    pub ticket_key: String,
    pub cloud: C,
}

fn millis() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(u64::MAX, |d| d.as_millis() as u64)
}

fn ticket_in(query: Option<&str>) -> Option<&str> {
    query?.split('&').find_map(|part| part.strip_prefix("ticket="))
}

/// Lets a page in, and serves it until it goes, its time is over or the machine stops. `bell` rings when the page says that somebody waits.
pub fn serve<C: Cloud>(line: TcpStream, shop: &Shop<C>, show: &Show, bell: &dyn Fn()) {
    let mut who = None;
    let _ = line.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = line.set_write_timeout(Some(Duration::from_secs(5)));
    #[allow(clippy::result_large_err)] // the form that the library asks for
    let door = |asked: &Request, mut answer: Response| {
        who = ticket_in(asked.uri().query())
            .filter(|_| asked.uri().path() == "/live")
            .and_then(|t| ticket::open(t, &shop.ticket_key, millis()));
        if who.is_none() {
            let mut no = ErrorResponse::new(None);
            *no.status_mut() = StatusCode::FORBIDDEN;
            return Err(no);
        }
        let offers = asked.headers().get_all("sec-websocket-protocol").iter().filter_map(|h| h.to_str().ok());
        if offers.flat_map(|h| h.split(',')).any(|name| name.trim() == PROTOCOL) {
            answer.headers_mut().insert("sec-websocket-protocol", HeaderValue::from_static(PROTOCOL));
        }
        Ok(answer)
    };
    let small = WebSocketConfig::default().max_message_size(Some(16 * 1024)).max_frame_size(Some(16 * 1024));
    let Ok(mut web) = tungstenite::accept_hdr_with_config(line, door, Some(small)) else { return };
    let Some(who) = who else { return };
    {
        let mut now = show.now();
        if now.lines >= MOST_LINES {
            return;
        }
        now.lines += 1;
    }
    let _ = web.get_ref().set_read_timeout(Some(LOOK));
    let mut page = Page { shop, who, seq: 0, screen: 0, changes: None };
    let why = page.talk(&mut web, show, bell).unwrap_or_else(|why| why.0);
    eprintln!("a line ends: {why}");
    let _ = web.close(None);
    let _ = web.flush();
    show.now().lines -= 1;
}

struct Page<'a, C> {
    shop: &'a Shop<C>,
    who: Ticket,
    seq: u32,
    /// The last screen that it got.
    screen: u32,
    /// None: it needs a new picture.
    changes: Option<u64>,
}

/// The line broke.
struct Over(String);
impl From<tungstenite::Error> for Over {
    fn from(e: tungstenite::Error) -> Self {
        // Of our library and never of a page, so no value of a customer is in it.
        Self(e.to_string())
    }
}

impl<C: Cloud> Page<'_, C> {
    fn talk(&mut self, web: &mut WebSocket<TcpStream>, show: &Show, bell: &dyn Fn()) -> Result<String, Over> {
        let mut heard = Instant::now();
        let mut ask_again = Instant::now();
        loop {
            if millis() >= self.who.until {
                return Ok("the ticket is over".into());
            }
            if heard.elapsed() > SILENT {
                return Ok("nobody is there".into());
            }
            let (closed, changes, screen) = {
                let now = show.now();
                let new = now.screen.as_ref().filter(|(number, ..)| *number != self.screen || self.changes != Some(now.changes));
                (now.closed, now.changes, new.cloned())
            };
            if closed {
                self.say(web, json!({ "t": "power", "state": "stopped" }))?;
                return Ok("the machine stops".into());
            }
            let mut whole = false;
            if self.changes != Some(changes) && Instant::now() >= ask_again {
                match self.shop.cloud.ask("shop_picture", json!({ "for_session": self.who.session })) {
                    // Somebody changed what this person may see. The door gives a new ticket.
                    Ok(picture) if picture["rightsVersion"] != json!(self.who.rights_version) => return Ok("other rights".into()),
                    Ok(mut picture) => {
                        picture["t"] = json!("snapshot");
                        picture["power"] = json!("on");
                        self.say(web, picture)?;
                        self.changes = Some(changes);
                        whole = true;
                    }
                    Err(Fail::Silent | Fail::Said(408 | 429 | 500..=599, _)) => ask_again = Instant::now() + Duration::from_secs(1),
                    Err(Fail::Said(status, word)) => return Ok(format!("no picture: {status} {word}")),
                }
            }
            // Nothing is sent before the first picture.
            if self.changes.is_some() {
                if self.who.sees == Sees::Everything
                    && let Some((number, frame, table)) = screen.filter(|(number, ..)| whole || *number != self.screen)
                {
                    self.say(web, full(number, &frame, &table))?;
                    self.screen = number;
                }
                if whole {
                    self.say(web, json!({ "t": "keyboard", "holder": "driver", "mine": false }))?;
                }
            }
            match web.read() {
                Ok(Message::Text(text)) => {
                    heard = Instant::now();
                    match serde_json::from_str::<Value>(&text).unwrap_or_default()["t"].as_str() {
                        Some("here") => self.say(web, json!({ "t": "here" }))?,
                        Some("look") => {
                            // Another phone can have added something that nobody told us about.
                            self.changes = None;
                            bell();
                        }
                        Some("need_snapshot") => self.changes = None,
                        Some("need_full_screen") => self.screen = 0,
                        // The keys of a person come with row 11a.
                        _ => {}
                    }
                }
                Ok(Message::Close(_)) => return Ok("the page closed it".into()),
                Ok(_) => heard = Instant::now(),
                Err(tungstenite::Error::Io(e)) if nothing_yet(&e) => {}
                Err(e) => return Err(e.into()),
            }
        }
    }

    fn say(&mut self, web: &mut WebSocket<TcpStream>, mut message: Value) -> Result<(), Over> {
        self.seq += 1;
        message["shopId"] = json!(self.shop.id);
        message["fence"] = json!(self.shop.fence);
        message["seq"] = json!(self.seq);
        let mut sent = web.send(Message::text(message.to_string()));
        // The library keeps what did not go out, and a flush goes on from there.
        while matches!(&sent, Err(tungstenite::Error::Io(e)) if e.kind() == ErrorKind::Interrupted) {
            sent = web.flush();
        }
        Ok(sent?)
    }
}

/// Nobody said anything, or Linux had something else to tell us, for example that an emulator has ended.
fn nothing_yet(e: &std::io::Error) -> bool {
    matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted)
}

fn full(number: u32, frame: &Frame, table: &str) -> Value {
    json!({
        "t": "screen", "full": true, "frame": number, "rows": frame.rows.count(), "cols": 80,
        "cells": STANDARD.encode(&frame.cells), "colours": STANDARD.encode(&frame.colours), "cursor": frame.cursor, "table": table,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use contract::Rows;
    use hmac::{Hmac, KeyInit, Mac};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};
    use tungstenite::client::IntoClientRequest;

    struct Database {
        rights: AtomicU32,
        asked: AtomicU32,
    }
    impl Cloud for Arc<Database> {
        fn ask(&self, name: &str, args: Value) -> Result<Value, Fail> {
            assert_eq!((name, args), ("shop_picture", json!({ "for_session": "s" })));
            self.asked.fetch_add(1, Ordering::SeqCst);
            Ok(json!({ "headRev": 3, "eventNo": 9, "rightsVersion": self.rights.load(Ordering::SeqCst), "paused": false, "jobs": [] }))
        }
        fn read(&self, _: &str) -> Result<Vec<u8>, Fail> {
            unreachable!()
        }
        fn write(&self, _: &str, _: &[u8]) -> Result<(), Fail> {
            unreachable!()
        }
        fn check(&self, _: Value) -> Result<Value, Fail> {
            unreachable!()
        }
    }
    const KEY: &str = "0707070707070707070707070707070707070707070707070707070707070707";
    fn signed(sees: &str, until: u64) -> String {
        let body = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .encode(json!({ "session": "s", "rightsVersion": 2, "sees": sees, "until": until }).to_string());
        let mut sum = Hmac::<sha2::Sha256>::new_from_slice(&[7; 32]).unwrap();
        sum.update(body.as_bytes());
        format!("{body}.{}", text::raw_hex(&sum.finalize().into_bytes()))
    }
    struct Bench {
        port: u16,
        show: Arc<Show>,
        database: Arc<Database>,
        rung: Arc<AtomicU32>,
    }
    fn bench() -> Bench {
        let (show, rung) = (Arc::new(Show::default()), Arc::new(AtomicU32::new(0)));
        let database = Arc::new(Database { rights: 2.into(), asked: 0.into() });
        let here = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = here.local_addr().unwrap().port();
        let shop = Arc::new(Shop { id: "shop".into(), fence: 4, ticket_key: KEY.into(), cloud: database.clone() });
        let (s, r) = (show.clone(), rung.clone());
        std::thread::spawn(move || {
            for line in here.incoming().flatten() {
                let (shop, s, r) = (shop.clone(), s.clone(), r.clone());
                std::thread::spawn(move || {
                    serve(line, &shop, &s, &|| {
                        r.fetch_add(1, Ordering::SeqCst);
                    })
                });
            }
        });
        Bench { port, show, database, rung }
    }
    type Line = WebSocket<tungstenite::stream::MaybeTlsStream<TcpStream>>;
    impl Bench {
        fn open(&self, path: &str) -> Option<Line> {
            let mut ask = format!("ws://127.0.0.1:{}{path}", self.port).into_client_request().unwrap();
            ask.headers_mut().insert("sec-websocket-protocol", HeaderValue::from_static(PROTOCOL));
            let (line, answer) = tungstenite::connect(ask).ok()?;
            assert_eq!(answer.headers()["sec-websocket-protocol"], PROTOCOL);
            Some(line)
        }
        fn page(&self, sees: &str) -> Line {
            self.open(&format!("/live?ticket={}", signed(sees, millis() + 60_000))).unwrap()
        }
    }
    fn next(line: &mut Line) -> Option<Value> {
        match line.read() {
            Ok(Message::Text(text)) => serde_json::from_str(&text).ok(),
            _ => None,
        }
    }
    fn frame(letter: u8) -> Frame {
        Frame { rows: Rows::from_count(25).unwrap(), cells: vec![letter; 2000], colours: vec![7; 2000], cursor: (9, 22) }
    }

    #[test]
    fn a_page_gets_a_picture_a_full_screen_and_the_keyboard_and_then_what_changes() {
        let b = bench();
        b.show.screen(&frame(b'A'), "cp860");
        let mut line = b.page("everything");
        let first: Vec<Value> = (0..3).map(|_| next(&mut line).unwrap()).collect();
        assert_eq!(
            first[0],
            json!({ "t": "snapshot", "shopId": "shop", "fence": 4, "seq": 1, "headRev": 3, "eventNo": 9, "rightsVersion": 2, "power": "on", "paused": false, "jobs": [] })
        );
        assert_eq!(
            (&first[1]["t"], &first[1]["full"], &first[1]["frame"], &first[1]["rows"], &first[1]["seq"]),
            (&json!("screen"), &json!(true), &json!(1), &json!(25), &json!(2))
        );
        assert_eq!(first[1]["cells"].as_str().unwrap().len(), 2668);
        assert_eq!(first[2], json!({ "t": "keyboard", "holder": "driver", "mine": false, "shopId": "shop", "fence": 4, "seq": 3 }));
        b.show.screen(&frame(b'A'), "cp860");
        b.show.screen(&frame(b'B'), "cp860");
        let screen = next(&mut line).unwrap();
        assert_eq!(
            (&screen["t"], &screen["frame"], &screen["seq"]),
            (&json!("screen"), &json!(2), &json!(4)),
            "the same screen is not sent twice"
        );
        b.show.changed();
        assert_eq!(
            ["snapshot", "screen", "keyboard"].map(String::from).to_vec(),
            (0..3).map(|_| next(&mut line).unwrap()["t"].as_str().unwrap().to_owned()).collect::<Vec<_>>()
        );
        line.send(Message::text(r#"{"t":"here"}"#)).unwrap();
        assert_eq!(next(&mut line).unwrap()["t"], "here");
        assert_eq!(b.rung.load(Ordering::SeqCst), 0);
        line.send(Message::text(r#"{"t":"look"}"#)).unwrap();
        assert_eq!(next(&mut line).unwrap()["t"], "snapshot");
        assert_eq!(b.rung.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn somebody_who_may_not_see_the_screen_never_gets_one() {
        let b = bench();
        b.show.screen(&frame(b'A'), "cp860");
        let mut line = b.page("no_screen");
        for ask in ["", r#"{"t":"need_full_screen"}"#, r#"{"t":"need_snapshot"}"#] {
            if !ask.is_empty() {
                line.send(Message::text(ask)).unwrap();
                b.show.screen(&frame(b'B'), "cp860");
            }
            line.send(Message::text(r#"{"t":"here"}"#)).unwrap();
            loop {
                let got = next(&mut line).unwrap();
                assert_ne!(got["t"], "screen");
                if got["t"] == "here" {
                    break;
                }
            }
        }
    }

    #[test]
    fn nobody_gets_in_without_a_ticket_of_this_machine() {
        let b = bench();
        let good = signed("everything", millis() + 60_000);
        for path in [
            "/live".into(),
            "/live?ticket=".into(),
            format!("/live?ticket={}", signed("everything", 1)),
            format!("/live?ticket={good}0"),
            format!("/other?ticket={good}"),
        ] {
            assert!(b.open(&path).is_none(), "{path}");
        }
        assert_eq!(b.database.asked.load(Ordering::SeqCst), 0);
    }

    /// It closed a page each time an emulator ended, in the middle of the save.
    #[test]
    fn an_interrupted_read_is_no_broken_line() {
        for (kind, goes_on) in [(ErrorKind::Interrupted, true), (ErrorKind::WouldBlock, true), (ErrorKind::ConnectionReset, false)] {
            assert_eq!(nothing_yet(&kind.into()), goes_on, "{kind}");
        }
    }

    #[test]
    fn other_rights_or_a_stop_end_the_line() {
        let b = bench();
        let mut line = b.page("everything");
        assert_eq!(next(&mut line).unwrap()["t"], "snapshot");
        assert_eq!(next(&mut line).unwrap()["t"], "keyboard");
        b.database.rights.store(3, Ordering::SeqCst);
        b.show.changed();
        assert_eq!(next(&mut line), None, "the door gives a new ticket");
        b.database.rights.store(2, Ordering::SeqCst);
        let mut line = b.page("everything");
        assert_eq!(next(&mut line).unwrap()["t"], "snapshot");
        assert_eq!(next(&mut line).unwrap()["t"], "keyboard");
        b.show.close(true);
        assert_eq!(next(&mut line).unwrap(), json!({ "t": "power", "state": "stopped", "shopId": "shop", "fence": 4, "seq": 3 }));
        assert_eq!(next(&mut line), None);
    }
}
