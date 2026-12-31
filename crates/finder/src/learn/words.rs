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
    "purg", "reorgan", "compact", "limpa", "zera", "azzer", "vacia", "wipe", "reset", "svuota", "clear", "destr", "distru", "overwr",
    "sovrasc", "sobresc", "sobregr", "zerstor", "uberschr", // print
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

/// German puts words together: "Tagesabschluss", "Ausdrucken", "Datenlöschung". These count anywhere in a word.
const INSIDE: &[&str] = &["abschluss", "druck", "losch", "loesch"];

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

/// Words that say a question is about keeping or adding a record. Only these make a Yes harmless.
/// "Sure", "confirm" and "continue" are not here: they stand behind a delete as often as behind a save.
const HARMLESS: &[&str] = &[
    "sav", "salv", "grav", "guard", "enreg", "speich", "corre", "richtig", // the record is right, keep it
    "novo", "nova", "nuov", "nuev", "neue", "inser", "inclu", "cadast", "aggiun", "agreg", "ajout", "hinzu", // a new one
    "another", "altro", "altra", "outro", "outra", "otro", "otra", "autre", "ancora", "encore", // one more
];
const HARMLESS_WHOLE: &[&str] = &["new", "add", "more", "mais", "neu", "noch"];
/// With one of these in a question, Yes can mean "do not keep it".
const TURNED: &[&str] = &[
    "without", "senza", "ohne", "sans", "discard", "descart", "scart", "verwerf", "lose", "loss", "lost", "losing", "perd", "verlier",
    "verlor", "ignor",
];
const TURNED_WHOLE: &[&str] = &[
    "no", "not", "nao", "non", "nicht", "kein", "keine", "pas", "sem", "sin", "nein", "never", "nunca", "mai", "don", "doesn", "won",
    "dont",
];
/// Leaving turns a question too. As the name of a key in a legend, or as another answer beside the chosen one, it does not.
const LEAVING: &[&str] = &["aband", "cancel", "annul", "anul", "exit", "quit", "usci", "sair", "leave", "abort", "salir"];
/// A word that means yes, and says nothing about to what.
const YES: &[&str] = &["conf", "accep", "accet", "acept", "akzept"];
const YES_WHOLE: &[&str] = &["ok", "yes", "sim", "si", "ja", "oui", "y", "s", "j", "o"];
const NO_WHOLE: &[&str] = &["no", "nao", "non", "nein", "n"];

/// What we can say about a question.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Judged {
    /// A word for delete, close, print and so on stands near it. Nobody says Yes, not even a person through us.
    Danger,
    /// Anything we cannot tell. A person has to read it.
    Unknown,
    Harmless,
}

pub fn says_yes(word: &str) -> bool {
    words(word).any(|w| starts(&w, YES) || YES_WHOLE.contains(&w.as_str()))
}

pub fn says_no(word: &str) -> bool {
    words(word).any(|w| NO_WHOLE.contains(&w.as_str()))
}

/// Only words for yes and no, like "Y=Yes" or "No".
pub fn only_answers(piece: &str) -> bool {
    let mut some = false;
    words(piece).all(|w| {
        some = true;
        YES_WHOLE.contains(&w.as_str()) || NO_WHOLE.contains(&w.as_str())
    }) && some
}

pub fn harmless(text: &str) -> bool {
    words(text).any(|w| starts(&w, HARMLESS) || HARMLESS_WHOLE.contains(&w.as_str()))
}

pub fn turned(text: &str) -> bool {
    words(text).any(|w| starts(&w, TURNED) || TURNED_WHOLE.contains(&w.as_str()))
}

pub fn leaving(text: &str) -> bool {
    any(text, LEAVING)
}

/// Titles are often written wide: "D E L E T E". Four single letters or more in a row are one word.
fn wide(text: &str) -> Option<String> {
    let mut got = String::new();
    let mut run = String::new();
    for w in words(text).chain(["  ".to_owned()]) {
        if w.chars().count() == 1 {
            run.push_str(&w);
            continue;
        }
        if run.chars().count() >= 4 {
            got.push_str(&run);
            got.push(' ');
        }
        run.clear();
    }
    (!got.is_empty()).then_some(got)
}

fn starts(word: &str, list: &[&str]) -> bool {
    list.iter().any(|s| word.starts_with(s))
}

fn any(text: &str, list: &[&str]) -> bool {
    words(text).any(|w| starts(&w, list))
}

/// Does the screen call this delete, post, close, purge, print or format?
pub fn dangerous(text: &str) -> bool {
    let bad = |t: &str| {
        words(t).any(|w| starts(&w, DANGER) || DANGER_WHOLE.contains(&w.as_str()))
            || any(t, CLOSE)
            || words(t).any(|w| INSIDE.iter().any(|i| w.contains(i)))
    };
    bad(text) || wide(text).is_some_and(|t| bad(&t))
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

/// Small words that hold a sentence together. They stand in many names of streets and people, and say nothing about one of them.
const SMALL: &[&str] = &[
    "de", "da", "do", "das", "dos", "em", "no", "na", "um", "uma", "os", "as", "ao", "por", "para", "com", "que", "se", // Portuguese
    "the", "of", "and", "or", "to", "in", "is", "are", "an", "on", "at", "for", "from", "with", "this", "that", "you", "it",
    "not", // English
    "di", "del", "della", "il", "lo", "la", "le", "gli", "per", "con", "un", "una", "si", // Italian
    "el", "los", "las", "en", "al", "y", "su", // Spanish
    "der", "die", "den", "ein", "und", "ist", "im", "von", "zu", // German
    "les", "des", "du", "et", "ou", "est", "une", // French
];

/// `word` in small plain letters.
pub fn small(word: &str) -> bool {
    SMALL.contains(&word)
}
