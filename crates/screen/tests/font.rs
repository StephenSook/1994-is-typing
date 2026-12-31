#[test]
fn font_pixels_match_spleen_at_each_ratio() {
    let result =
        std::process::Command::new("python3").args(["-I", "tests/font_pixels.py"]).status().expect("python3 to decode the font sheets");
    assert!(result.success(), "font sheet pixels");
}
