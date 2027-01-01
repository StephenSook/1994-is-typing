//! The runner of one machine. AWS starts it inside the picture of the machine, long before it has a shop. The `run` hook brings the shop.
//!
//! When it falls over, the script around it starts it again. The orders lie in a file that only we can read, and the count goes up, so
//! the database knows the new runner from the old one.

use runner::cloud::{Https, Orders};
use runner::doors::{self, HOOKS, PAGE, listen};
use runner::emulator::Starter;
use runner::live::{self, Shop, Show};
use runner::typist::Stopped;
use runner::work::{Line, Machine, Place};
use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::mpsc::{RecvTimeoutError, Sender, channel};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

/// Why the runner looks at its line.
enum Bell {
    Orders,
    Look,
    /// The machine slept, and the clock of the old computer stood still.
    Woke,
}

fn setting(name: &str, other: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| other.into())
}

/// Only for us: the secret of the shop is in it.
fn keep(file: &Path, text: &[u8]) -> std::io::Result<()> {
    let part = file.with_extension("part");
    let _ = fs::remove_file(&part);
    let mut out = fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&part)?;
    out.write_all(text)?;
    out.sync_all()?;
    fs::rename(part, file)
}

/// The hook brings a text inside a text.
fn orders_in(body: &[u8]) -> Option<String> {
    let hook: serde_json::Value = serde_json::from_slice(body).ok()?;
    let text = hook["runHookPayload"].as_str()?;
    serde_json::from_str::<Orders>(text).ok().map(|_| text.to_owned())
}

fn hooks(state: PathBuf, bell: Sender<Bell>, show: Arc<Show>) -> std::io::Result<u16> {
    listen(HOOKS, move |asked| match asked.hook() {
        Some("run") => {
            let Some(text) = orders_in(&asked.body) else { return 400 };
            // A second call never brings another shop into this machine.
            if state.join("orders").exists() {
                return 409;
            }
            if keep(&state.join("orders"), text.as_bytes()).is_err() || bell.send(Bell::Orders).is_err() {
                return 500;
            }
            200
        }
        Some("resume") => {
            show.close(false);
            let _ = bell.send(Bell::Woke);
            200
        }
        // No files are stored here: what is not checked by now is typed again by the next machine.
        Some("suspend" | "terminate") => {
            show.close(true);
            // Each line says its last word and closes.
            std::thread::sleep(Duration::from_millis(300));
            200
        }
        Some("ready" | "validate") => 200,
        _ => 404,
    })
}

/// One more than the runner before.
fn count(state: &Path) -> std::io::Result<u32> {
    let file = state.join("runner");
    let now = fs::read_to_string(&file).ok().and_then(|t| t.trim().parse::<u32>().ok()).unwrap_or(0) + 1;
    keep(&file, now.to_string().as_bytes())?;
    Ok(now)
}

fn main() -> ExitCode {
    let state = PathBuf::from(setting("RUNNER_STATE", "/run/runner"));
    let place = Place {
        programs: setting("RUNNER_PROGRAMS", "/programs").into(),
        work: setting("RUNNER_WORK", "/work").into(),
        starter: Starter {
            command: setting("RUNNER_EMULATOR", "dosbox").split_whitespace().map(String::from).collect(),
            owner: setting("RUNNER_OLD_USER", "").parse().ok(),
            log: state.join("emulator.log"),
        },
    };
    let (bell, heard) = channel();
    let show = Arc::new(Show::default());
    // Empty until the orders are here. No page can come before that, because nobody has a ticket.
    let shop = Arc::new(OnceLock::<Shop<Https>>::new());
    let (to_look, to_page, its_shop, its_show) = (bell.clone(), bell.clone(), shop.clone(), show.clone());
    let to_live = move |line| {
        if let Some(shop) = its_shop.get() {
            live::serve(line, shop, &its_show, &|| drop(to_page.send(Bell::Look)));
        }
    };
    let seen = show.clone();
    let page = doors::page(PAGE, to_live, move |asked| {
        if asked.method != "POST" || asked.path != "/look" {
            return 404;
        }
        // Somebody added something.
        seen.changed();
        if to_look.send(Bell::Look).is_ok() { 200 } else { 500 }
    });
    if let Err(e) = page.and(hooks(state.clone(), bell, show.clone())) {
        eprintln!("no port: {}", e.kind());
        return ExitCode::FAILURE;
    }

    // A runner that came back finds its orders. A new one waits for them.
    while !state.join("orders").exists() {
        if heard.recv().is_err() {
            return ExitCode::FAILURE;
        }
    }
    let orders = fs::read(state.join("orders")).ok().and_then(|b| serde_json::from_slice::<Orders>(&b).ok());
    let (Some(orders), Ok(count)) = (orders, count(&state)) else { return ExitCode::FAILURE };
    let reservation = orders.reservation_id.clone();
    let (id, fence, ticket_key) = (orders.shop_id.clone(), orders.fence, orders.ticket_key.clone());
    let cloud = Https::new(orders, count);
    let _ = shop.set(Shop { id, fence, ticket_key, cloud: cloud.clone() });
    let mut machine = Machine::new(cloud, place, show, reservation);
    eprintln!("runner {count} begins");
    loop {
        match machine.ready() {
            Ok(()) => {}
            Err(Stopped::NotOurs) => return ExitCode::SUCCESS,
            Err(why) => {
                eprintln!("not ready: {why:?}");
                return ExitCode::FAILURE;
            }
        }
        loop {
            if machine.line() == Line::NotOurs {
                return ExitCode::SUCCESS;
            }
            let first = loop {
                match heard.recv_timeout(Duration::from_millis(250)) {
                    Ok(first) => break first,
                    Err(RecvTimeoutError::Timeout) => machine.glance(),
                    Err(RecvTimeoutError::Disconnected) => return ExitCode::FAILURE,
                }
            };
            // Many rings while it worked are one look.
            std::thread::sleep(Duration::from_millis(20));
            if std::iter::once(first).chain(heard.try_iter()).any(|b| matches!(b, Bell::Woke)) {
                machine.forget();
                break;
            }
        }
    }
}
