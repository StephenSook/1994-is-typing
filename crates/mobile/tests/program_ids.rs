#![allow(clippy::unwrap_used)]
use std::{fs, path::Path};

fn check_sources(dir: &Path, ids: &[String]) -> usize {
    let mut count = 0;
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            count += check_sources(&path, ids);
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            let source = fs::read_to_string(&path).unwrap().to_lowercase();
            for id in ids {
                assert!(!source.contains(id), "{} names {id}", path.display());
            }
            count += 1;
        }
    }
    count
}

#[test]
fn the_engine_names_no_program() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut ids = Vec::new();
    for entry in fs::read_dir(root.join("../../programs")).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() && !path.file_name().unwrap().to_str().unwrap().starts_with('_') {
            let manifest: serde_json::Value = serde_json::from_str(&fs::read_to_string(path.join("manifest.json")).unwrap()).unwrap();
            ids.push(manifest["id"].as_str().unwrap().to_lowercase());
        }
    }
    assert!(!ids.is_empty());
    assert!(check_sources(&root.join("src"), &ids) > 0);
}
