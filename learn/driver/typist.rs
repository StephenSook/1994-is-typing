//! The cloud driver, line by line. First line `{map, job, rowKey}`, each later line one screen `{rows, cells, colours, cursor, ms}`.
//! The line `"missed"` says that the last answer did not go in, because another screen stood there by then. The driver has no way back, and
//! it always gives the same answers to the same screens. So a new one sees all the old screens but the last.
use contract::{FormMap, Job, Rows};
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

fn said(action: Action) -> Value {
    match action {
        Action::Key(key) => json!({ "key": key }),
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
        let action = said(driver.see(&screen, ms));
        seen.push((screen, ms));
        writeln!(out, "{}", json!({ "do": action, "phase": driver.phase() }))?;
    }
    Ok(())
}
