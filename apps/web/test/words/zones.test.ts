import { expect, it } from 'vitest';
import { stateZones, usShop, shopClock } from '../../src/words/zones';

const winter = new Date('2025-01-10T12:00Z');
const summer = new Date('2025-07-10T12:00Z');
const time = (timeZone: string, country = 'US') => shopClock({ country, timeZone }, 'en-GB').time;

it('every_us_state_clock', () => {
  const codes = 'AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY';
  expect(Object.keys(stateZones).sort().join(' ')).toBe(codes);
  for (const [state, zones] of Object.entries(stateZones)) {
    expect(zones.length).toBeGreaterThan(0);
    for (const zone of zones) {
      expect(usShop(state, zone)).toEqual({ country: 'US', timeZone: zone });
      expect(time(zone)(winter)).toMatch(/^\d\d:\d\d$/);
    }
    if (zones.length > 1) expect(usShop(state)).toBeUndefined();
  }
  expect(usShop('FL')).toBeUndefined();
  expect(usShop('FL', 'America/Phoenix')).toBeUndefined();
  expect(usShop('FL', 'America/Chicago')?.timeZone).toBe('America/Chicago');
  expect(stateZones.AZ).toContain('America/Shiprock');
  expect(stateZones.AZ).toContain('America/Phoenix');
  expect(stateZones.HI).toContain('Pacific/Honolulu');
  expect([winter, summer].map(time('America/Phoenix'))).toEqual(['05:00', '05:00']);
  expect([winter, summer].map(time('America/Shiprock'))).toEqual(['05:00', '06:00']);
  expect([winter, summer].map(time('Pacific/Honolulu'))).toEqual(['02:00', '02:00']);
});

it('fractional_hour_zones', () => {
  expect(() => time('+05:30', 'IN')).toThrow(RangeError);
  expect(time('Asia/Kolkata', 'IN')(winter)).toBe('17:30');
  expect(time('Asia/Kathmandu', 'NP')(winter)).toBe('17:45');
});

it('clock_changes_while_running', () => {
  const clock = shopClock({ country: 'US', timeZone: 'America/New_York' }, 'en-GB');
  expect(clock.time(new Date('2025-03-09T06:59Z'))).toBe('01:59');
  expect(clock.time(new Date('2025-03-09T07:00Z'))).toBe('03:00');
  expect(clock.date(new Date('2025-01-01T01:00Z'))).toBe('31/12/2024');
});
