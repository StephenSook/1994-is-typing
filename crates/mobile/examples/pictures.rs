//! Draws one whole job for the Swift and the Kotlin test: what the camera would see at each step, and the key that must
//! follow. `pictures <folder>`. No picture is from a camera.
#![allow(clippy::unwrap_used)]
#[path = "../../../tests/eye/camera.rs"]
#[allow(dead_code)]
mod camera;
#[path = "../../../tests/eye/pages.rs"]
#[allow(dead_code)]
mod pages;
#[path = "../tests/program/mod.rs"]
mod program;

use camera::Camera;
use contract::{Mode, Rows};
use oldscreen::driver::{Action, Look, Session};
use pages::{Page, alphabet};
use program::{Program, job, job_json, map, pictures, pictures_json, table, values, walk};
use serde_json::json;
use std::path::PathBuf;

fn main() {
    let folder = PathBuf::from(std::env::args_os().nth(1).unwrap());
    std::fs::create_dir_all(&folder).unwrap();
    let mut size = (0, 0);
    let mut write = |name: &str, camera: Camera, old: &Program| {
        let (bytes, attrs) = old.page();
        let photo = camera.shoot(&Page { name: String::new(), rows: Rows::R25, table: table(), bytes, attrs });
        size = (photo.width, photo.height);
        std::fs::write(folder.join(name), photo.pixels).unwrap();
    };
    let mut old = Program::new();
    // A lamp in the glass, over the middle of the menu.
    write("glare.grey", Camera { glare: Some(255), ..Default::default() }, &old);
    let mut session = Session::start(map(), job(&values()), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut steps = Vec::new();
    let mut fields = Vec::new();
    while fields.is_empty() {
        let picture = format!("{:02}.grey", steps.len());
        write(&picture, Camera::default(), &old);
        let lines: Vec<String> = old.screen().text().split('\n').map(str::to_owned).collect();
        let press = loop {
            match session.see(Look::Clear(&old.screen())) {
                Action::Wait => {}
                Action::Press(cleared) => {
                    let key = cleared.key();
                    old.press(key);
                    break json!(key);
                }
                Action::ReadBack { fields: all, .. } => {
                    fields = all.into_iter().map(|f| json!({"key": f.key, "shown": f.shown})).collect();
                    break json!(null);
                }
                other => panic!("{other:?}"),
            }
        };
        steps.push(json!({"picture": picture, "lines": lines, "press": press}));
    }
    let letters: Vec<u8> = alphabet(table()).into_iter().filter(|&b| table().picture(b) != Some('█')).collect();
    let script = json!({
        "about": "Drawn by crates/mobile/examples/pictures.rs. No picture is from a camera.",
        "width": size.0, "height": size.1, "table": table().name(), "tableSha": table().sha_hex(), "letters": letters,
        "inks": [[7, 177, 44], [0x4f, 244, 84], [0x31, 60, 137], [8, 110, 44], [23, 177, 60], [31, 244, 60], [55, 177, 137]],
        "map": serde_json::to_string(&map()).unwrap(), "job": job_json("old_pc", &values()), "cloudJob": job_json("cloud", &values()),
        "pictures": pictures_json(), "passAfter": walk().pass_after, "steps": steps, "fields": fields,
    });
    std::fs::write(folder.join("script.json"), script.to_string()).unwrap();
}
