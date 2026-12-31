#[test]
fn reads_portuguese_letters() {
    let bytes = web::encode("cp860", "não").expect("encode");
    assert_eq!(bytes, b"n\x84o");
    assert_eq!(web::decode("cp860", &bytes).expect("decode"), "não");
    assert!(web::encode("860", "não").is_err());
    assert!(web::decode("cp860", &[0]).is_err());
}

#[test]
fn reads_43_and_50_lines() {
    for rows in [25, 43, 50] {
        let frame = b"A\x07".repeat(rows * 80);
        let screen = web::read_screen("cp860", rows as u32, &frame).expect("screen");
        assert_eq!(screen.lines().count(), rows);
        assert!(screen.lines().all(|line| line == "A".repeat(80)));
        assert!(web::read_screen("cp860", rows as u32, &frame[1..]).is_err());
    }
}

#[test]
fn a_bad_directory_cannot_hide_file_bytes() {
    let meta = r#"{"tables":[],"storageTable":"cp860","files":[["X",1]]}"#;
    assert!(web::read_book(meta, &[1]).is_ok());
    assert!(web::read_book(meta, &[]).is_err());
    assert!(web::read_book(meta, &[1, 2]).is_err());
    assert!(web::read_book(&meta.replace("[\"X\",1]", "[\"X\",1],[\"X\",1]"), &[1, 2]).is_err());
    assert!(web::compare(meta, &[1]).is_err());
    assert!(web::check(meta, &[1]).is_err());
}
