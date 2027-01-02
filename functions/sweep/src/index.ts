/** Once an hour, for the phone that sent an entry and then lost its signal. */
import { asService } from '@1994/lambda/database';
import { machinesOnAws } from '@1994/lambda/machines';
import { secret, setting } from '@1994/lambda/secret';
import { house } from '@1994/lambda/shop';
import { sweep } from './work.ts';

const h = house(setting('GATE_URL'));
const tools = { call: asService(h.backend), machines: machinesOnAws(setting('MACHINE_IMAGE'), setting('AWS_REGION')), key: () => secret(setting('GATEKEEPER_KEY')), house: h };

export async function handler() {
  const report = await sweep(tools);
  // The last good run. An alarm rings when this line is missing, or when `failed` is not 0.
  console.warn(JSON.stringify({ sweep: report }));
  return report;
}
