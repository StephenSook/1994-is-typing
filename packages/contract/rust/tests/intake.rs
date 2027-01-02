//! Which boxes a request has to hold. TypeScript runs the same list.
#![allow(clippy::unwrap_used)]

use contract::{AddJob, Form, Role};
use serde_json::{Value, json};
use std::{fs, path::PathBuf};

fn read(path: &str) -> Value {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    serde_json::from_str(&fs::read_to_string(root.join(path)).unwrap()).unwrap()
}

#[test]
fn a_request_holds_the_boxes_that_its_form_asks_for() {
    let all = read("packages/contract/recorded/intake.json");
    let cases = all["cases"].as_array().unwrap();
    assert!(cases.len() >= 28);
    let mut wrong = vec![];
    for case in cases {
        let mut job = read("packages/contract/recorded/requests/sccv-customer.json")["value"].take();
        for key in case["drop"].as_array().into_iter().flatten() {
            job["values"].as_object_mut().unwrap().remove(key.as_str().unwrap()).unwrap();
        }
        for (key, value) in case["put"].as_object().into_iter().flatten() {
            job["values"][key] = value.clone();
        }
        for (key, value) in case["form"].as_object().into_iter().flatten() {
            job[key] = value.clone();
        }
        if case["kind"] == "edit" {
            job["kind"] = "edit".into();
            job["editsRow"] = json!({"key": "23", "rowVersion": 1, "seenHash": "0".repeat(64)});
        }
        let mut form: Form = contract::read_value(&read("programs/sccv/form.json")).unwrap();
        for (key, roles) in case["hiddenFor"].as_object().into_iter().flatten() {
            form.fields.iter_mut().find(|f| f.key == *key).unwrap().hidden_for = serde_json::from_value(roles.clone()).unwrap();
        }
        let role: Role = serde_json::from_value(case["role"].clone()).unwrap();
        let said = contract::read_value::<AddJob>(&json!({ "job": job })).and_then(|asked| {
            Some(form.request_problems(&asked.job.0, role)).filter(|p| !p.is_empty()).map_or(Ok(()), |p| Err(p.join("; ")))
        });
        if said.is_ok() != case["good"].as_bool().unwrap() {
            wrong.push(format!("{}: {said:?}", case["name"]));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
