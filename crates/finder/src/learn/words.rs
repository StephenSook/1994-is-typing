//! Words that old programs use for the same few things, by how they begin, without accents, in small letters.
//! They are general words of six languages. No word is here because one program has it.

/// How a word is compared: "Exclusão" becomes "exclusao".
pub fn plain(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' | 'å' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c => c,
        })
        .collect()
}

pub fn words(text: &str) -> impl Iterator<Item = String> {
    plain(text).split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_owned).collect::<Vec<_>>().into_iter()
}

/// Delete, purge, print, format: a word that begins like this names a key that is never pressed.
const DANGER: &[&str] = &[
    // delete, in English, Portuguese, Italian, Spanish, French, German
    "delet", "erase", "remov", "exclu", "apaga", "elimin", "cancell", "borra", "suprim", "supprim", "effac", "losch", "loesch", "entfern",
    // purge and pack
    "purg", "reorgan", "compact", "limpa", "zera", "azzer", "vacia", "wipe", "reset", "svuota", // print
    "print", "stampa", "imprim", "impress", "druck", "listagem", // format
    "format",
];
/// Whole words. "Post" posts a day, "postcode" does not.
const DANGER_WHOLE: &[&str] = &[
    "del",
    "canc",
    "pack",
    "post",
    "posting",
    "postar",
    "buchen",
    "verbuchen",
    "contabilizar",
    "contabilizza",
    "comptabiliser",
    "void",
    "kill",
    "drop",
];
/// Close, as in close the day or close the register. With Esc it only closes a window.
const CLOSE: &[&str] = &["close", "closing", "fecha", "chiud", "chius", "cerrar", "cierre", "clotur", "abschluss", "schliess"];

const SAVE: &[&str] =
    &["ok", "sav", "salv", "grav", "conf", "regis", "guard", "enreg", "speich", "accep", "accet", "acept", "valid", "store", "write"];
const ADD: &[&str] =
    &["insert", "inser", "new", "add", "inclu", "novo", "nova", "nuov", "nuev", "aggiun", "agreg", "append", "neu", "ajout", "cadast"];
const LIST: &[&str] = &[
    "look", "list", "elenc", "cerc", "busc", "proc", "sear", "find", "selec", "selez", "scel", "esco", "pick", "choo", "tabel", "consult",
];
const LEAVE: &[&str] = &[
    "esc", "exit", "quit", "sai", "usci", "abort", "aband", "annul", "cancel", "retorn", "return", "back", "main", "go", "volta", "torna",
];
/// Another one? Go on? The question after a save that a blank form follows.
const MORE: &[&str] =
    &["mais", "continu", "another", "more", "altro", "altra", "ancora", "otro", "outro", "outra", "again", "encore", "noch"];

fn starts(word: &str, list: &[&str]) -> bool {
    list.iter().any(|s| word.starts_with(s))
}

fn any(text: &str, list: &[&str]) -> bool {
    words(text).any(|w| starts(&w, list))
}

/// Does the screen call this delete, post, close, purge, print or format?
pub fn dangerous(text: &str) -> bool {
    words(text).any(|w| starts(&w, DANGER) || DANGER_WHOLE.contains(&w.as_str())) || any(text, CLOSE)
}

/// The same, for the key Esc, that may close a window.
pub fn dangerous_leaving(text: &str) -> bool {
    words(text).any(|w| (starts(&w, DANGER) && !w.starts_with("cancell")) || DANGER_WHOLE.contains(&w.as_str()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Danger,
    Save,
    Add,
    List,
    Leave,
    Other,
}

pub fn role(text: &str) -> Role {
    if dangerous(text) {
        return Role::Danger;
    }
    [(LEAVE, Role::Leave), (ADD, Role::Add), (SAVE, Role::Save), (LIST, Role::List)]
        .into_iter()
        .find(|(list, _)| any(text, list))
        .map_or(Role::Other, |(_, role)| role)
}

pub fn asks_for_more(text: &str) -> bool {
    any(text, MORE)
}
