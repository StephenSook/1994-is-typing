// The page's own code against the deployed test backend. It checks every answer with the shared contract.
// Started by page.py, which hands over the address and the public key. Nobody is signed in here.
import { backend } from '../../apps/web/src/phone/backend';

const { SPIKE_URL: url, SPIKE_KEY: publishableKey } = process.env;
const id = () => crypto.randomUUID();
// There is no Gatekeeper in this test, so a wake gets a plain "no".
const page = () => backend({ url: url!, publishableKey: publishableKey!, gate: 'https://gate.example.com', request: async () => new Response('{}', { status: 404 }) });

test('a guest opens a shop, sends a job and reads it back', async () => {
  const guest = page();
  const shop = await guest.openGuestShop();
  const job = { id: id(), deviceId: id(), shopId: shop.shopId, placeVersion: 1, place: 'cloud', kind: 'add', formId: 'customer', formVersion: 1,
    values: { name: 'Page Guest', phone: '555 0142', credit_limit: '20' } } as const;
  expect(await guest.addJob(job)).toMatchObject({ id: job.id, state: 'waiting', queuePosition: 0 });
  expect(await guest.readJob(job.id)).toMatchObject({ id: job.id, state: 'waiting' });
  expect(await guest.findRecords('customer', '')).toEqual([]);

  const other = page();
  await other.openGuestShop();
  await expect(other.readJob(job.id)).rejects.toMatchObject({ code: 'PT404' });
});

test('the shapes of a saved job and a record fit the contract', async () => {
  const { SPIKE_SHOP: shopId, SPIKE_CREDENTIAL: guestCredential, SPIKE_JOB: jobId } = process.env;
  const guest = backend({ url: url!, publishableKey: publishableKey!, gate: 'https://gate.example.com', session: { contract: 1, shopId, guestCredential } as never });
  expect(await guest.readJob(jobId!)).toMatchObject({ state: 'saved', receipt: { hidden: false } });
  expect(await guest.findRecords('customer', 'saved')).toHaveLength(1);
});
