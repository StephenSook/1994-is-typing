//! The cloud driver, line by line. First line `{map, job, rowKey}`, each later line one screen `{rows, cells, colours, cursor, ms}`.
//! The line `"missed"` says that the last answer did not go in, because another screen stood there by then. The driver has no way back, and
//! it always gives the same answers to the same screens. So a new one sees all the old screens but the last.
use contract::{FormMap, Job, Key, OpenBy, Phase, Rows, Step};
use driver::{Action, Driver};
use screen::Screen;
use serde_json::{Value, json};
use std::error::Error;
use std::io::{BufRead, Write};
use text::Table;

fn bytes(hex: &Value) -> Result<Vec<u8>, Box<dyn Error>> {
    let hex = hex.as_str().ok_or("no hex")?;
    (0..hex.len()).step_by(2).map(|i| Ok(u8::from_str_radix(hex.get(i..i + 2).ok_or("half a byte")?, 16)?)).collect()
}

/// The box whose value this text is, told by the step that the driver is in now. In `Fill` box i has the places 2i and 2i + 1, the second one
/// after it was typed. Behind the keys to a record comes the value of the box that finds it. Any other text is a key of the map.
fn whose(map: &FormMap, now: Phase) -> Option<&str> {
    let (place, keys) = (now.at as usize % 1_000, map.start_keys.len() + map.open_row.keys.len());
    let column = match &map.open_row.by {
        OpenBy::Column => map.open_row.column.as_ref(),
        _ => Some(&map.key_column),
    };
    let found = match now.step {
        Step::Fill if place % 2 == 1 => map.boxes.get(place / 2),
        Step::Reopen if place == keys + 1 => map.boxes.iter().find(|b| Some(&b.column) == column),
        _ => None,
    };
    found.map(|b| b.key.as_str())
}

fn said(action: Action, map: &FormMap, now: Phase) -> Value {
    match action {
        Action::Key(key) => json!({ "box": matches!(key, Key::Text(_)).then(|| whose(map, now)).flatten(), "key": key }),
        Action::Wait => json!("Wait"),
        Action::StartChecking => json!("StartChecking"),
        Action::CheckFiles => json!("CheckFiles"),
        Action::Reopen => json!("Reopen"),
        Action::ScreenVerified(seen) => json!({ "verified": seen.boxes.iter().map(|b| json!([b.key, b.shown])).collect::<Vec<_>>() }),
        end => json!({ "end": format!("{end:?}") }),
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut lines = std::io::stdin().lock().lines();
    let mut out = std::io::stdout().lock();
    let start: Value = serde_json::from_str(&lines.next().ok_or("no map")??)?;
    let map: FormMap = serde_json::from_value(start["map"].clone())?;
    let job: Job = serde_json::from_value(start["job"].clone())?;
    let mut driver = match Driver::new(&map, &job, start["rowKey"].as_str()) {
        Ok(driver) => driver,
        Err(why) => return Ok(writeln!(out, "{}", json!({ "refused": format!("{why:?}") }))?),
    };
    writeln!(out, "{}", json!("ready"))?;
    let table = Table::by_name(&map.text.screen.table).ok_or("no such table")?;
    let mut seen: Vec<(Screen, u64)> = Vec::new();
    for line in lines {
        let page: Value = serde_json::from_str(&line?)?;
        if page == "missed" {
            seen.pop();
            driver = Driver::new(&map, &job, start["rowKey"].as_str()).map_err(|why| format!("{why:?}"))?;
            seen.iter().for_each(|(screen, ms)| drop(driver.see(screen, *ms)));
            writeln!(out, "{}", json!("missed"))?;
            continue;
        }
        let rows = [Rows::R25, Rows::R43, Rows::R50].into_iter().find(|r| Some(r.count() as u64) == page["rows"].as_u64()).ok_or("rows")?;
        let screen = Screen::from_parts(&bytes(&page["cells"])?, &bytes(&page["colours"])?, rows, serde_json::from_value(page["cursor"].clone())?, &table)?;
        let ms = page["ms"].as_u64().ok_or("ms")?;
        let action = driver.see(&screen, ms);
        let action = said(action, &map, driver.phase());
        seen.push((screen, ms));
        writeln!(out, "{}", json!({ "do": action, "phase": driver.phase() }))?;
    }
    Ok(())
}
