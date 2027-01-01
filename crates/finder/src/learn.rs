//! The decisions of the learner that must be right. Everything here is pure: screens and files go in, an answer comes out.
//! The part that presses keys is `learn/`. It asks here before each command key, and it may not call a record saved by itself.

pub mod cover;
pub mod cue;
pub mod danger;
pub mod evidence;
pub mod gate;
pub mod invent;
pub mod look;
pub mod map;
pub mod names;
pub mod place;
pub mod private;
pub mod proof;
pub mod question;
pub mod saved;
pub mod words;

pub use look::Frame;
