// The list of files that stands beside each program of ours, as FILES.sha256. The page and the build read it in the same way.

export interface Listed { hash: string; name: string }
/** Its lines can end as on Windows, and a star can stand before the name. The source code beside some programs is not for a shop, so it is left out. */
export const listed = (text: string): Listed[] =>
  [...text.matchAll(/^([0-9a-f]{64}) [ *](?:files|book)\/(.+)$/gm)].map(([, hash, name]) => ({ hash: hash!, name: name! }));
/** What a Mac puts into a folder by itself. Git does not take it either. */
export const isLitter = (name: string) => /^(\.DS_Store|\._.*)$/.test(name);
