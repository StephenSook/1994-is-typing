//! One emulator with one old program in it, and its own web address on this computer.

use crate::keyboard::Memory;
use base64::{Engine, engine::general_purpose::STANDARD};
use contract::ProgramManifest;
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

/// DOSBox Staging answers here and nowhere else.
pub const PORT: u16 = 8086;

/// The memory of the old computer through the web server of the emulator.
pub struct Web(pub u16);
impl Web {
    /// A new connection for each call. On a kept one the second half of an answer waits 42 ms for our side (spike 2a).
    fn call(&self, head: &str, body: &[u8]) -> io::Result<(u16, Vec<u8>)> {
        let to = SocketAddr::from((Ipv4Addr::LOCALHOST, self.0));
        let mut line = TcpStream::connect_timeout(&to, Duration::from_secs(2))?;
        line.set_read_timeout(Some(Duration::from_secs(8)))?;
        line.set_write_timeout(Some(Duration::from_secs(8)))?;
        let length = if body.is_empty() { String::new() } else { format!("Content-Length: {}\r\n", body.len()) };
        let mut all = format!("{head}Host: 127.0.0.1\r\nConnection: close\r\n{length}\r\n").into_bytes();
        all.extend(body);
        line.write_all(&all)?;
        let mut got = Vec::new();
        line.read_to_end(&mut got)?;
        parted(&got).ok_or_else(|| io::ErrorKind::InvalidData.into())
    }
}

fn parted(answer: &[u8]) -> Option<(u16, Vec<u8>)> {
    let end = answer.windows(4).position(|w| w == b"\r\n\r\n")?;
    let status = std::str::from_utf8(answer.get(..end)?).ok()?.split(' ').nth(1)?.parse().ok()?;
    Some((status, answer[end + 4..].to_vec()))
}

impl Memory for Web {
    fn read(&mut self, at: u32, size: usize) -> io::Result<Vec<u8>> {
        match self.call(&format!("GET /api/v1/memory/{at}/{size} HTTP/1.1\r\n"), &[])? {
            (200, body) if body.len() == size => Ok(body),
            _ => Err(io::ErrorKind::InvalidData.into()),
        }
    }
    fn swap(&mut self, at: u32, was: &[u8], now: &[u8]) -> io::Result<bool> {
        let only_if = STANDARD.encode(was);
        let head = format!("PUT /api/v1/memory/{at} HTTP/1.1\r\nContent-Type: application/octet-stream\r\nIf-Match: {only_if}\r\n");
        match self.call(&head, now)?.0 {
            200 => Ok(true),
            412 => Ok(false),
            _ => Err(io::ErrorKind::InvalidData.into()),
        }
    }
}

/// How this machine starts an emulator: the words before the settings. In the image they also take every right away from it.
#[derive(Debug, Clone)]
pub struct Starter {
    pub command: Vec<String>,
    /// The user that the command changes to.
    pub owner: Option<u32>,
    /// The file for what the emulator says. It never holds a value of a customer.
    pub log: PathBuf,
}

pub struct Emulator {
    child: Child,
    folder: PathBuf,
    owner: Option<u32>,
    pub web: Web,
}

/// Every setting and every line that the emulator gets. One mount, and after it no more mounts and no more settings.
fn words(manifest: &ProgramManifest, folder: &Path) -> Vec<String> {
    let start = &manifest.start;
    let mut set: std::collections::BTreeMap<&str, String> = start.conf.iter().map(|(k, v)| (k.as_str(), v.clone())).collect();
    set.insert("machine", start.machine.clone());
    set.insert("keyboard_layout", start.keyboard.clone());
    set.insert("country", start.dos_country.to_string());
    set.insert("webserver_enabled", "on".into());
    set.insert("webserver_port", PORT.to_string());
    let mut all: Vec<String> = ["--noprimaryconf", "--nolocalconf"].map(String::from).into();
    all.extend(set.into_iter().flat_map(|(k, v)| ["--set".to_owned(), format!("{k}={v}")]));
    let lines = [format!("mount c {}", folder.display()), "c:".into(), "config -securemode".into()];
    all.extend(lines.into_iter().chain(start.command.split(';').map(String::from)).flat_map(|line| ["-c".to_owned(), line]));
    all
}

impl Emulator {
    /// `zone` is the time zone of the shop. The old program dates its sales by it.
    pub fn start(starter: &Starter, manifest: &ProgramManifest, folder: &Path, zone: &str) -> io::Result<Self> {
        let mut web = Web(PORT);
        if web.read(0x449, 1).is_ok() {
            // Its keys would go into another book.
            return Err(io::Error::new(io::ErrorKind::AddrInUse, "another emulator still answers"));
        }
        let (first, rest) = starter.command.split_first().ok_or(io::ErrorKind::InvalidInput)?;
        let log = std::fs::File::create(&starter.log)?;
        let child = Command::new(first)
            .args(rest)
            .args(words(manifest, folder))
            // Nothing that we know may reach the old side, so it does not get our environment.
            .env_clear()
            .envs([
                ("PATH", "/usr/local/bin:/usr/bin:/bin"),
                ("HOME", "/tmp"),
                ("SDL_VIDEODRIVER", "dummy"),
                ("SDL_AUDIODRIVER", "dummy"),
                ("TZ", zone),
            ])
            .stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log)
            .spawn()?;
        let mut it = Self { child, folder: folder.to_owned(), owner: starter.owner, web };
        let until = Instant::now() + Duration::from_secs(20);
        while it.web.read(0x449, 1).is_err() {
            if !it.runs() || Instant::now() > until {
                return Err(io::Error::new(io::ErrorKind::TimedOut, "the emulator did not start"));
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        Ok(it)
    }

    pub fn runs(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub fn stop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }

    /// Waits until the old program has closed every file of the book. An open file can still change.
    pub fn closed(&self) -> io::Result<()> {
        let until = Instant::now() + Duration::from_secs(5);
        while holds(self.child.id(), &self.folder, self.owner)? {
            if Instant::now() > until {
                return Err(io::Error::new(io::ErrorKind::ResourceBusy, "the program keeps a file open"));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Ok(())
    }
}

impl Drop for Emulator {
    /// None is left behind, also after an error: it would answer for the next one.
    fn drop(&mut self) {
        self.stop();
    }
}

/// Does this process hold a file of the folder open? The folder itself does not count: the mount holds that.
/// The look runs as the user of the old program. Without a further right, Linux shows the open files of a process only to its own user.
/// Whatever goes wrong here counts as held, because a wrong "closed" would freeze half a record.
fn holds(process: u32, folder: &Path, owner: Option<u32>) -> io::Result<bool> {
    let mut list = Command::new("/bin/ls");
    list.args(["-l", &format!("/proc/{process}/fd")]).env_clear().stdin(Stdio::null()).stderr(Stdio::null());
    if let Some(user) = owner {
        list.uid(user).gid(user);
    }
    let list = list.output()?;
    Ok(!list.status.success() || names_one(&String::from_utf8_lossy(&list.stdout), folder))
}
fn names_one(list: &str, folder: &Path) -> bool {
    list.contains(&format!("-> {}/", folder.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Answers each call with the next of these, and gives back what it heard.
    fn server(answers: Vec<&'static [u8]>) -> (Web, std::thread::JoinHandle<Vec<String>>) {
        let here = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = here.local_addr().unwrap().port();
        let heard = std::thread::spawn(move || {
            let hear = |answer: &[u8]| {
                let (mut line, _) = here.accept().unwrap();
                let mut got = vec![0; 4096];
                let n = line.read(&mut got).unwrap();
                line.write_all(answer).unwrap();
                String::from_utf8_lossy(&got[..n]).into_owned()
            };
            answers.into_iter().map(hear).collect()
        });
        (Web(port), heard)
    }

    #[test]
    fn memory_is_read_and_changed_over_the_web_address() {
        let (mut web, heard) = server(vec![
            b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n\x03P",
            b"HTTP/1.1 200 OK\r\n\r\n\x03",
            b"HTTP/1.1 200 OK\r\n\r\n",
            b"HTTP/1.1 412 Precondition Failed\r\n\r\n",
            b"HTTP/1.1 500 No\r\n\r\n",
            b"nonsense",
        ]);
        assert_eq!(web.read(1097, 2).unwrap(), [3, 80]);
        assert!(web.read(1097, 2).is_err(), "a short answer is none");
        assert!(web.swap(1050, &[1, 2], &[3, 4]).unwrap());
        assert!(!web.swap(1050, &[1, 2], &[3, 4]).unwrap(), "the memory was another one");
        assert!(web.swap(1050, &[1, 2], &[3, 4]).is_err());
        assert!(web.read(1097, 2).is_err());
        let heard = heard.join().unwrap();
        assert!(heard[0].starts_with("GET /api/v1/memory/1097/2 HTTP/1.1\r\n"), "{}", heard[0]);
        assert!(heard[2].starts_with("PUT /api/v1/memory/1050 HTTP/1.1\r\n") && heard[2].contains("If-Match: AQI=\r\n"), "{}", heard[2]);
    }

    #[test]
    fn an_open_file_of_the_book_is_seen_and_the_folder_alone_is_not() {
        let list = |to: &str| format!("total 0\nlrwx------ 1 old old 64 Jan  1 20:00 7 -> {to}\n");
        for (to, held) in [("/work/book/CVBCLIEN.DBF", true), ("/work/book", false), ("/work/bookshelf/A", false), ("socket:[1]", false)] {
            assert_eq!(names_one(&list(to), Path::new("/work/book")), held, "{to}");
        }
        assert!(holds(u32::MAX, Path::new("/work/book"), None).unwrap(), "nobody could look, so nobody says closed");
    }

    #[test]
    fn nothing_is_mounted_after_the_lock_and_the_program_comes_last() {
        let manifest: ProgramManifest = serde_json::from_str(include_str!("../../../programs/sccv/manifest.json")).unwrap();
        let all = words(&manifest, Path::new("/work/book"));
        let lines: Vec<&str> = all.windows(2).filter(|w| w[0] == "-c").map(|w| w[1].as_str()).collect();
        assert_eq!(lines, ["mount c /work/book", "c:", "config -securemode", "set CLIPPER=F40", "SCCV.EXE"]);
        for set in ["webserver_enabled=on", "keyboard_layout=po 860", "country=55", "machine=svga_s3", "cpu_cycles=20000"] {
            assert!(all.contains(&set.to_owned()), "{set}");
        }
    }
}
