/** The Gatekeeper: the door of a shop, the bell that wakes its machine, and the addresses of its copies. */
import { asService, asVisitor } from '@1994/lambda/database';
import { machinesOnAws } from '@1994/lambda/machines';
import { secret, setting } from '@1994/lambda/secret';
import { house } from '@1994/lambda/shop';
import { guarded, type WebEvent } from '@1994/lambda/web';
import { linksOnAws } from './links.ts';
import { work, type Tools } from './work.ts';

const h = house('');
const tools: Tools = {
  call: asService(h.backend), visitor: (bearer) => asVisitor(h.backend, h.publishableKey, bearer), links: linksOnAws(setting('BOOKS')),
  machines: machinesOnAws(setting('MACHINE_IMAGE'), setting('AWS_REGION')), key: () => secret(setting('GATEKEEPER_KEY')), house: h,
};

// AWS makes the address of this function after the function, so it cannot be one of its settings. AWS also fills in this name, not the visitor.
export const handler = (event: WebEvent) => guarded(() => work(event, { ...tools, house: { ...h, gate: `https://${event.requestContext?.domainName}` } }));
