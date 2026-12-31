export interface Shop {
  country: string;
  timeZone: string;
}

// US boundaries follow 49 CFR Part 71. Keep IANA names so a clock can follow local changes.
const east = 'America/New_York';
const central = 'America/Chicago';
const mountain = 'America/Denver';
const pacific = 'America/Los_Angeles';
const boise = 'America/Boise';

export const stateZones = {
  AK: ['America/Anchorage', 'America/Adak', 'America/Juneau', 'America/Metlakatla', 'America/Nome', 'America/Sitka', 'America/Yakutat'],
  AL: [central], AR: [central], AZ: ['America/Phoenix', 'America/Shiprock'],
  CA: [pacific], CO: [mountain], CT: [east], DC: [east], DE: [east],
  FL: [east, central], GA: [east], HI: ['Pacific/Honolulu'], IA: [central], ID: [boise, pacific],
  IL: [central],
  IN: ['America/Indiana/Indianapolis', 'America/Indiana/Knox', 'America/Indiana/Marengo',
    'America/Indiana/Petersburg', 'America/Indiana/Tell_City', 'America/Indiana/Vevay',
    'America/Indiana/Vincennes', 'America/Indiana/Winamac', central, 'America/Kentucky/Louisville'],
  KS: [central, mountain], KY: ['America/Kentucky/Louisville', 'America/Kentucky/Monticello', east, central],
  LA: [central], MA: [east], MD: [east], ME: [east], MI: ['America/Detroit', 'America/Menominee'],
  MN: [central], MO: [central], MS: [central], MT: [mountain], NC: [east],
  ND: [central, mountain, 'America/North_Dakota/Beulah', 'America/North_Dakota/Center', 'America/North_Dakota/New_Salem'],
  NE: [central, mountain], NH: [east], NJ: [east], NM: [mountain], NV: [pacific, mountain], NY: [east],
  OH: [east], OK: [central], OR: [pacific, boise], PA: [east], RI: [east], SC: [east],
  SD: [central, mountain], TN: [central, east], TX: [central, mountain], UT: [mountain],
  VA: [east], VT: [east], WA: [pacific], WI: [central], WV: [east], WY: [mountain],
} as const;

export function usShop(state: string, choice?: string): Shop | undefined {
  if (!Object.hasOwn(stateZones, state)) return;
  const zones: readonly string[] = stateZones[state as keyof typeof stateZones];
  const timeZone = choice ?? (zones.length === 1 ? zones[0] : undefined);
  if (timeZone && zones.includes(timeZone)) return { country: 'US', timeZone };
}

export function shopClock({ timeZone }: Shop, locale: string) {
  if (!timeZone || /^[+-]/.test(timeZone)) throw new RangeError('timeZone');
  // Shiprock is a legacy IANA link. Some browsers accept only its target.
  if (timeZone === 'America/Shiprock') timeZone = 'America/Denver';
  const date = new Intl.DateTimeFormat(locale, { timeZone });
  const time = new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit' });
  return { date: (when: Date) => date.format(when), time: (when: Date) => time.format(when) };
}
