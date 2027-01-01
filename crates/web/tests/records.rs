//! The records of a whole book, asked in the way that the page and the server ask.
use serde_json::{Value, json};
use std::{fs, path::Path};

/// The question about the starting book of S.C.C.V., and its files one after the other.
fn sccv() -> (Value, Vec<u8>) {
    let dir = Path::new("../../programs/sccv");
    let read = |name: &str| serde_json::from_str::<Value>(&fs::read_to_string(dir.join(name)).expect(name)).expect(name);
    let (manifest, map) = (read("manifest.json"), read("map.json"));
    let (mut files, mut bytes) = (Vec::new(), Vec::new());
    for name in manifest["bookFiles"].as_array().expect("files") {
        let data = fs::read(dir.join("book").join(name.as_str().expect("name"))).expect("file");
        files.push(json!([name, data.len()]));
        bytes.extend(data);
    }
    (json!({ "tables": manifest["tables"], "storageTable": map["text"]["storage"]["table"], "files": files, "map": map }), bytes)
}

fn ask(meta: &Value, bytes: &[u8]) -> Value {
    serde_json::from_str(&web::records(&meta.to_string(), bytes).expect("an answer")).expect("json")
}

#[test]
fn the_starting_records_come_by_the_fields_of_the_form() {
    let (meta, bytes) = sccv();
    let answer = ask(&meta, &bytes);
    let list = answer["Ok"].as_array().expect("a list");
    assert_eq!(list.len(), 22);
    assert_eq!(
        list[7],
        json!({ "formId": "customer", "key": "8", "values": {
            "address": "RUA DO EXEMPLO, 107", "birthday": "08/08/62", "cic": "11122233307007", "city": "SALVADOR", "code": "8",
            "group": "N", "name": "SAMPLE, HEITOR HORTENSIA", "phone": "00195550107", "postcode": "40010000", "rg": "1112223077",
            "state": "BA"
        } })
    );
}

#[test]
fn a_map_that_does_not_fit_says_so() {
    let (meta, bytes) = sccv();
    for (name, value, about) in [("file", "OTHER.DBF", "OTHER.DBF"), ("keyColumn", "NOMCLI", "CVBCLIEN.DBF")] {
        let mut wrong = meta.clone();
        wrong["map"][name] = json!(value);
        let answer = ask(&wrong, &bytes);
        assert_eq!((&answer["Err"]["code"], &answer["Err"]["about"]), (&json!("map"), &json!(about)));
    }
    let mut wrong = meta.clone();
    wrong["map"]["boxes"][2]["column"] = json!("NOBODY");
    assert_eq!(ask(&wrong, &bytes)["Err"]["about"], json!("address"));
    let mut none = meta.clone();
    none.as_object_mut().expect("meta").remove("map");
    assert_eq!(web::records(&none.to_string(), &bytes).expect_err("no map"), "missing map");
}
