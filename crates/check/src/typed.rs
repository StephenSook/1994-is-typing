use crate::{Input, Reason, keys, reason, rows, seen_hash, values};
use contract::{Checked, Diff, Folder, Job, Proof, Row, SideKind, Table, Typed, Vals};
use std::collections::BTreeSet;

fn row<'a>(t: &'a Table, key: &str) -> Result<&'a Row, Reason> {
    t.live().find(|r| r.key == key).ok_or_else(|| reason("key", &t.file, "the row is missing"))
}

fn edit(i: &Input, before: &Folder, after: &Folder, new: &Row, asked: &Vals) -> Result<(), Reason> {
    let Job::Edit { edits_row, .. } = &i.job else { return Ok(()) };
    let map = &i.map;
    let t = rows::table(before, &map.file)?;
    keys::alone(t, &edits_row.key)?;
    let old = row(t, &edits_row.key)?;
    // The same words in other bytes are a change of the key too.
    if old.number != new.number || new.key != edits_row.key || old.bytes.get(&map.key_column) != new.bytes.get(&map.key_column) {
        return Err(reason("key", &map.file, "the wrong record was edited"));
    }
    if i.fields.len() != map.boxes.len()
        || !map.boxes.iter().all(|b| i.fields.iter().any(|f| f.key == b.key && f.rule == *b && f.problems().is_empty()))
    {
        return Err(reason("map", "fields", "need the matching form to check visible fields"));
    }
    let mut public = Vals::new();
    for f in &i.fields {
        if f.hidden_for.is_empty() {
            let value = old.values.get(&f.rule.column).ok_or_else(|| reason("conflict", &f.key, "cannot read the previous value"))?;
            public.insert(f.key.clone(), values::display(&f.rule, value)?);
        }
    }
    if i.row_version != Some(edits_row.row_version) || seen_hash(&public) != edits_row.seen_hash {
        return Err(reason("conflict", &map.file, "the row version or visible values changed"));
    }
    for c in &t.columns {
        let name = &c.name;
        let other = old.bytes.get(name) != new.bytes.get(name);
        let moved = other || (c.kind == "M" && rows::memo_pointer(before, t, old, name) != rows::memo_pointer(after, t, new, name));
        let approved = map.boxes.iter().any(|b| b.column == *name && asked.contains_key(&b.key));
        let side = map
            .side_changes
            .iter()
            .any(|s| s.file == map.file && s.column.as_ref() == Some(name) && c.kind != "M" && values::may_become(s.kind, c, new));
        // The program may write a text again at the end of its file. The map says for which column.
        let allowed = |s: &contract::SideChange| s.file == map.file && s.column.as_ref() == Some(name) && s.kind == SideKind::Memo;
        if moved && !other && !approved {
            if map.side_changes.iter().any(allowed) {
                continue;
            }
            return Err(reason("field", name, "the text is the same, but it stands at another place, and the map does not allow that"));
        }
        if moved && !approved && !side {
            return Err(reason("field", name, "an unasked column changed"));
        }
    }
    Ok(())
}

pub fn proof(i: &Input, before: &Folder, after: &Folder, diff: &Diff) -> Result<Proof, Reason> {
    let map = &i.map;
    let (form, version, asked, typed, add) = match (&i.job, &i.draft.proof) {
        (Job::Add { form_id, form_version, values, .. }, Proof::Add { typed, .. }) => (form_id, form_version, values, typed, true),
        (Job::Edit { form_id, form_version, values, .. }, Proof::Edit { typed, .. }) => (form_id, form_version, values, typed, false),
        _ => return Err(reason("request", "kind", "expected a typed job")),
    };
    if form != &map.form_id || version != &map.version || map.form_id.is_empty() {
        return Err(reason("map", "formId", "wrong form or version"));
    }
    let change = match (&diff.added[..], &diff.changed[..], &diff.deleted[..], add) {
        ([r], [], [], true) | ([], [r], [], false) if r.file == map.file => r,
        _ => return Err(reason("rows", &map.file, "expected one business change in this table")),
    };
    let table = rows::table(after, &map.file)?;
    let new = row(table, &change.key)?;
    if typed.changed_row_key != change.key
        || typed.file_row_key != new.key
        || typed.screen_row_key != new.key
        || map.side_changes.iter().any(|s| s.file == map.file && s.column.as_ref() == Some(&map.key_column))
    {
        return Err(reason("key", &map.file, "the file, screen and changed row must identify one record"));
    }
    let key = keys::column(table, &map.key_column)?;
    if add {
        keys::is_new(rows::table(before, &map.file)?, map, key, new)?;
    }
    let mut boxes = BTreeSet::new();
    let mut columns = BTreeSet::new();
    for b in &map.boxes {
        if !boxes.insert(&b.key)
            || !columns.insert(&b.column)
            || b.at.0 >= 50
            || u16::from(b.at.1) + u16::from(b.at.2) > 80
            || !table.columns.iter().any(|c| c.name == b.column && !b.column.is_empty())
            || map.side_changes.iter().any(|s| s.file == map.file && s.column.as_ref() == Some(&b.column))
        {
            return Err(reason("map", &b.key, "check screen coordinates and unique business columns"));
        }
        // The program asks for a customer number, and the person does not know the next free one. The machine picks it.
        // A key in words, like a name, is always the person's own.
        let picked = b.column == map.key_column && b.number.is_some();
        if add && !picked && !asked.contains_key(&b.key) {
            return Err(reason("field", &b.key, "missing field, even an empty box must be sent"));
        }
    }
    if add {
        for c in table.columns.iter().filter(|c| c.name != map.key_column && !columns.contains(&c.name) && c.kind != "padding") {
            let own = map.side_changes.iter().find(|s| {
                s.file == map.file
                    && s.column.as_ref() == Some(&c.name)
                    && matches!(s.kind, SideKind::Counter | SideKind::Date)
                    && c.kind != "M"
            });
            if !values::starts_clean(own.map(|s| s.kind), c, new) {
                return Err(reason("field", &c.name, "new row has a value nobody asked for"));
            }
        }
    }
    if let Some(k) = asked.keys().find(|k| !boxes.contains(k)) {
        return Err(reason("field", k, "unknown field"));
    }
    if asked.is_empty() || *asked != typed.asked {
        return Err(reason("asked", "asked", "the approved fields differ from the request"));
    }
    if !typed.reopened_same
        || !asked.keys().filter(|k| !typed.not_seen_on_screen.contains(k)).eq(typed.screen_readback.keys())
        || typed.not_seen_on_screen.iter().any(|k| !asked.contains_key(k))
    {
        return Err(reason("screen", "screenReadback", "missing or unexpected screen evidence"));
    }
    edit(i, before, after, new, asked)?;
    let mut found = Vals::new();
    let mut found_bytes = Vals::new();
    for b in &map.boxes {
        let col = table.columns.iter().find(|c| c.name == b.column).ok_or_else(|| reason("map", &b.key, "missing column"))?;
        let Some(want) = asked.get(&b.key) else {
            if add {
                // The number of the new row still has to fit its box. The receipt shows it as the key of the row, and not
                // among the fields, because nobody asked for it.
                let raw = new.values.get(&b.column).ok_or_else(|| reason("key", &map.file, "the new key cannot be read"))?;
                values::read(b, col, map, new, &values::display(b, raw)?)?;
            }
            continue;
        };
        let (value, bytes) = values::read(b, col, map, new, want)?;
        if !typed.not_seen_on_screen.contains(&b.key) && typed.screen_readback.get(&b.key) != Some(want) {
            return Err(reason("screen", &b.key, "the reopened box differs from the approved text"));
        }
        if typed.asked_bytes.get(&b.key) != Some(&bytes) {
            return Err(reason("bytes", &b.key, "asked bytes differ from storage"));
        }
        found.insert(b.key.clone(), value);
        found_bytes.insert(b.key.clone(), bytes);
    }
    let typed = Typed {
        file: map.file.clone(),
        changed_row_key: change.key.clone(),
        file_row_key: new.key.clone(),
        screen_row_key: typed.screen_row_key.clone(),
        asked: asked.clone(),
        screen_readback: typed.screen_readback.clone(),
        found,
        asked_bytes: found_bytes.clone(),
        found_bytes,
        not_seen_on_screen: typed.not_seen_on_screen.clone(),
        reopened_same: true,
        rows_before: diff.rows_before,
        rows_after: diff.rows_after,
    };
    Ok(if add { Proof::Add { typed, old_rows_same: true } } else { Proof::Edit { typed, other_rows_same: true } })
}
