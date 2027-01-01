// What the owner has to tell before a program may be uploaded, and when that stops. The upload itself does not exist yet.
import type { Answers, Sheet } from '../extras/fit/verdict';

export interface Owner { maker: string; country: string; zone: string; drive: string }
export type Need = 'folder' | 'maker' | 'own' | 'letters' | 'country' | 'zone' | 'drive' | 'pcs';
/** `reading`, `open` and `unknown`: the owner told everything, but the answer itself is not there yet. */
export type Step = { state: 'stopped' | 'reading' | 'unknown' | 'ready' } | { state: 'open'; n: number } | { state: 'missing'; missing: Need[] };

/** A rented program stops first, whatever else was said. So does every program that should be left alone. `folder`: it was read. */
export function uploadStep(answers: Answers, owner: Owner, folder: boolean, { verdict, open }: Pick<Sheet, 'verdict' | 'open'>, reading = false): Step {
  if (answers.own === 'rent' || verdict === 'leave') return { state: 'stopped' };
  if (reading) return { state: 'reading' };
  const has: Record<Need, boolean> = {
    folder, maker: owner.maker.trim() !== '', own: answers.own !== undefined && answers.own !== 'unsure', letters: answers.letters !== undefined,
    country: owner.country !== '', zone: owner.zone !== '', drive: owner.drive !== '', pcs: answers.pcs === 'one',
  };
  const missing = (Object.keys(has) as Need[]).filter((need) => !has[need]);
  if (missing.length) return { state: 'missing', missing };
  return verdict === 'open' ? { state: 'open', n: open } : { state: verdict === 'unknown' ? 'unknown' : 'ready' };
}

/** The countries of ISO 3166-1. */
export const COUNTRIES = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ '
  + 'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM '
  + 'PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
export const DRIVES = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'];
