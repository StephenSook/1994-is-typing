//! The part of the machine that is ours. It types, freezes and asks. It never says Saved: only the database does.
#![cfg_attr(test, allow(clippy::unwrap_used))]

pub mod book;
pub mod cloud;
pub mod doors;
pub mod draft;
pub mod emulator;
pub mod keyboard;
pub mod live;
pub mod ticket;
pub mod typist;
pub mod work;
