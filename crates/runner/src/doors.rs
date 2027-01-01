//! The two ports of the machine: one for the page and the bell, one for the hooks of AWS. AWS gives a visitor a key for the first only.

use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::time::Duration;

pub const PAGE: u16 = 8080;
pub const HOOKS: u16 = 9000;
const HOOK: &str = "/aws/lambda-microvms/runtime/v1/";
const MOST: usize = 64 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub struct Asked {
    pub method: String,
    pub path: String,
    pub body: Vec<u8>,
}
impl Asked {
    /// `run`, `resume` and so on, when AWS asks for a hook.
    pub fn hook(&self) -> Option<&str> {
        self.path.strip_prefix(HOOK).filter(|_| self.method == "POST")
    }
}

/// Linux can interrupt a read, for example when an emulator ends. That says nothing about the line.
fn until_heard(mut read: impl FnMut() -> io::Result<usize>) -> io::Result<usize> {
    loop {
        match read() {
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            end => return end,
        }
    }
}

/// One plain request. None for anything else, also for one that is too long.
fn read(line: &mut impl Read) -> Option<Asked> {
    let mut all = Vec::new();
    let mut part = [0; 4096];
    let mut more = |all: &mut Vec<u8>| {
        let n = until_heard(|| line.read(&mut part)).ok().filter(|n| *n > 0 && all.len() <= MOST)?;
        all.extend(&part[..n]);
        Some(())
    };
    let end = loop {
        if let Some(end) = all.windows(4).position(|w| w == b"\r\n\r\n") {
            break end;
        }
        more(&mut all)?;
    };
    let head = String::from_utf8(all[..end].to_vec()).ok()?;
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let (method, path) = (first.next()?.to_owned(), first.next()?.to_owned());
    let length = lines.filter_map(|l| l.split_once(':')).find(|(name, _)| name.eq_ignore_ascii_case("content-length"));
    let length: usize = length.map_or(Ok(0), |(_, n)| n.trim().parse()).ok().filter(|n| *n <= MOST)?;
    while all.len() < end + 4 + length {
        more(&mut all)?;
    }
    Some(Asked { method, path, body: all[end + 4..end + 4 + length].to_vec() })
}

/// Does this line want the live pages? It only looks, so whoever serves it still reads the whole request.
fn wants_live(line: &TcpStream) -> bool {
    let mut first = [0; 9];
    // The head comes in one piece, and who sends it in crumbs is no page of ours.
    line.set_read_timeout(Some(Duration::from_secs(5))).is_ok()
        && matches!(until_heard(|| line.peek(&mut first)), Ok(9))
        && first == *b"GET /live"
}

/// The port of the page: a live line goes to `live`, everything else gets an answer.
pub fn page(
    port: u16,
    live: impl Fn(TcpStream) + Send + Sync + 'static,
    answer: impl Fn(Asked) -> u16 + Send + Sync + 'static,
) -> io::Result<u16> {
    each(port, move |line| if wants_live(&line) { live(line) } else { drop(serve(line, &answer)) })
}

fn serve(mut line: TcpStream, answer: &impl Fn(Asked) -> u16) -> io::Result<()> {
    line.set_read_timeout(Some(Duration::from_secs(5)))?;
    line.set_write_timeout(Some(Duration::from_secs(5)))?;
    let status = read(&mut line).map_or(400, answer);
    write!(line, "HTTP/1.1 {status} \r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}")
}

pub fn listen(port: u16, answer: impl Fn(Asked) -> u16 + Send + Sync + 'static) -> io::Result<u16> {
    each(port, move |line| drop(serve(line, &answer)))
}

/// Listens from now on. Each line has its own thread, so a slow one holds up nobody.
fn each(port: u16, take: impl Fn(TcpStream) + Send + Sync + 'static) -> io::Result<u16> {
    let here = TcpListener::bind(("0.0.0.0", port))?;
    let port = here.local_addr()?.port();
    let take = Arc::new(take);
    std::thread::spawn(move || {
        for line in here.incoming().flatten() {
            let take = take.clone();
            std::thread::spawn(move || take(line));
        }
    });
    Ok(port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_is_read_whole_and_nothing_strange_gets_through() {
        let got =
            read(&mut &b"POST /aws/lambda-microvms/runtime/v1/run HTTP/1.1\r\nHost: x\r\ncontent-length: 5\r\n\r\nhello"[..]).unwrap();
        assert_eq!((got.hook(), got.body.as_slice()), (Some("run"), &b"hello"[..]));
        assert_eq!(read(&mut &b"GET /aws/lambda-microvms/runtime/v1/run HTTP/1.1\r\n\r\n"[..]).unwrap().hook(), None);
        assert_eq!(read(&mut &b"POST /look HTTP/1.1\r\n\r\n"[..]).unwrap().hook(), None);
        for bad in [
            "",
            "POST /run",
            "POST /run HTTP/1.1\r\ncontent-length: 9\r\n\r\nshort",
            "POST /run HTTP/1.1\r\ncontent-length: 99999999\r\n\r\n",
            "POST /run HTTP/1.1\r\ncontent-length: -1\r\n\r\n",
        ] {
            assert_eq!(read(&mut bad.as_bytes()), None, "{bad:?}");
        }
    }

    #[test]
    fn a_port_answers_with_the_status() {
        let port = listen(0, |asked| if asked.path == "/look" { 200 } else { 404 }).unwrap();
        for (path, status) in [("/look", "HTTP/1.1 200"), ("/other", "HTTP/1.1 404")] {
            let mut line = TcpStream::connect(("127.0.0.1", port)).unwrap();
            write!(line, "POST {path} HTTP/1.1\r\n\r\n").unwrap();
            let mut got = String::new();
            line.read_to_string(&mut got).unwrap();
            assert!(got.starts_with(status), "{got}");
        }
    }
}
