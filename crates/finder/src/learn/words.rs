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

/// Delete, purge, print, format: where a word begins like this, no key goes in without the yes of a person.
const DANGER: &[&str] = &[
    // delete, in English, Portuguese, Italian, Spanish, French, German
    "delet",
    "erase",
    "remov",
    "exclu",
    "apaga",
    "elimin",
    "cancell",
    "borra",
    "suprim",
    "supprim",
    "effac",
    "losch",
    "loesch",
    "entfern",
    // purge and pack
    "purg",
    "reorgan",
    "compact",
    "limpa",
    "zera",
    "azzer",
    "vacia",
    "wipe",
    "reset",
    "svuota",
    "clear",
    "destr",
    "distru",
    "overwr",
    "sovrasc",
    "sobresc",
    "sobregr",
    "zerstor",
    "uberschr", // print
    "print",
    "stampa",
    "imprim",
    "impress",
    "druck",
    "listagem", // format
    "format",   // the same in Dutch
    "verwijder",
    "schrap",
    "vernietig",
    "afdruk",
    "opschon",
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
    "wis",
    "wissen",
];
/// Close, as in close the day or close the register.
const CLOSE: &[&str] =
    &["close", "closing", "fecha", "chiud", "chius", "cerrar", "cierre", "clotur", "abschluss", "schliess", "afsluit", "sluit"];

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
    "salir", "sortir", "beend", "verlass", "abbr",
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
const YES: &[&str] = &["conf", "accep", "accet", "aceit", "acept", "akzept"];
const YES_WHOLE: &[&str] = &["ok", "yes", "sim", "si", "ja", "oui", "y", "s", "j", "o"];
const NO_WHOLE: &[&str] = &["no", "nao", "non", "nein", "n"];

/// Words in front of the small box of a menu: "Your choice", "Option". A letter there takes a line of the menu.
const CHOOSE: &[&str] = &[
    "choice", "choos", "option", "select", "opcao", "opcion", "opzion", "scelt", "scegl", "seleci", "selecc", "selez", "escolh",
    "eleccion", "wahl", "auswahl", "waehl", "choix", "choisi",
];

pub fn asks_to_choose(text: &str) -> bool {
    any(text, CHOOSE)
}

/// What we can say about a question.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Judged {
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

fn starts(word: &str, list: &[&str]) -> bool {
    list.iter().any(|s| word.starts_with(s))
}

fn any(text: &str, list: &[&str]) -> bool {
    words(text).any(|w| starts(&w, list))
}

/// Does one of these words say delete, post, close, purge, print or format?
pub fn dangerous(text: &str) -> bool {
    words(text)
        .any(|w| starts(&w, DANGER) || starts(&w, CLOSE) || DANGER_WHOLE.contains(&w.as_str()) || INSIDE.iter().any(|i| w.contains(i)))
}

/// The dangerous word on this line, whatever stands around it or between its letters: `[D]elete`, `D E L E T E`, `F2Delete`. It reads no
/// layout, so it finds too much rather than too little.
pub fn anywhere(line: &str) -> Option<String> {
    let mut apart = String::new(); // digits and capitals begin a new word
    let mut last = ' ';
    for c in line.chars() {
        if c.is_ascii_digit() != last.is_ascii_digit() || (last.is_lowercase() && c.is_uppercase()) {
            apart.push(' ');
        }
        apart.push(c);
        last = c;
    }
    let close: String = line.chars().filter(|c| c.is_alphabetic() || *c == ' ').collect();
    let parts: Vec<&str> = close.split_whitespace().collect();
    // One letter that stands alone can belong to the letters behind it.
    let joined = (0..parts.len()).map(|i| {
        let single = parts[i..].iter().take_while(|p| p.chars().count() == 1).count();
        parts[i..(i + single + 1).min(parts.len())].concat()
    });
    [line.to_owned(), apart, close.clone()].into_iter().chain(joined).find_map(|t| words(&t).chain([t.clone()]).find(|w| dangerous(w)))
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
