export const dropDatabase = (name: string) => new Promise<void>((done, fail) => {
  const ask = indexedDB.deleteDatabase(name);
  ask.onsuccess = () => done();
  ask.onerror = () => fail(ask.error);
  // An older page in another tab holds it open. The browser deletes it as soon as that tab is closed.
  ask.onblocked = () => fail(Error(`${name} is still open in another tab`));
});

/**
 * Takes away all that this page keeps in this browser. The page has this address for itself, so everything here is its
 * own, and a new kind of store cannot be missed. `known` names the databases where a browser cannot list them.
 */
export async function forgetBrowser(known: readonly string[]): Promise<void> {
  for (const store of [() => localStorage, () => sessionStorage]) try { store().clear(); } catch { /* a private window keeps nothing */ }
  const names = 'databases' in indexedDB ? (await indexedDB.databases()).map((d) => d.name!) : known;
  await Promise.all(names.map(dropDatabase));
}
