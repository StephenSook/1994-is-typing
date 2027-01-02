// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "הרשומה כבר לא נמצאת בקבצים שנשמרו.",
  changed: "הרשומה שונתה בתוכנה הישנה.",
  hint: "בקבצים יש שינויים שלא אנחנו הקלדנו. אם מחזירים את העותק, הם אובדים.",
  unread: "המחשב הישן נעצר לפני שהספקנו לקרוא אותו.",
  same: "יש בספר לקוח עם אותן מילים.",
} satisfies Record<Key, string>;
