//! The door for the page /learn. JSON describes a question, and files travel once and are kept here under a name of their folder.
//! Every decision is in the crate `finder`, the same code that the learner asks on our own computer. `walk` holds the few rules
//! that stand in `learn/*.py` there.
mod ask;
mod folders;
pub mod walk;

pub use ask::Rules;
use std::cell::RefCell;
use wasm_bindgen::prelude::wasm_bindgen;

thread_local! {
    static RULES: RefCell<Rules> = RefCell::default();
}

/// Keep the files of one copy. `list` holds the names and lengths, in the order of the bytes.
#[wasm_bindgen]
pub fn keep(folder: &str, list: &str, bytes: &[u8]) -> Result<(), String> {
    RULES.with_borrow_mut(|r| r.keep(folder, list, bytes))
}

#[wasm_bindgen]
pub fn forget(folder: &str) {
    RULES.with_borrow_mut(|r| r.forget(folder));
}

#[wasm_bindgen]
pub fn ask(question: &str) -> Result<String, String> {
    RULES.with_borrow(|r| r.ask(question))
}
