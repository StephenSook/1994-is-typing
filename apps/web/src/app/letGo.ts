// What a page knows of a shop, and how it lets go of it.
import type { Now } from './now';

/** The newest version that anybody named of this job. 0: nobody did. */
export const versionOf = ({ page, answers, heard }: Pick<Now, 'page' | 'answers' | 'heard'>, id: string) =>
  Math.max(0, ...[page?.jobs.get(id)?.stateVersion, page?.omitted.get(id), answers.get(id)?.stateVersion, heard?.get(id)].filter((n) => n !== undefined));
/**
 * The one place where a page lets go of a shop: another shop, the end of it, the practice copy, or a person who may see more or less than before.
 * Nothing that it was told stays. Only the versions do, so that an older picture is not believed later. What is shown next comes out of the next picture.
 */
export const letGo = (now: Now) => ({
  page: null, answers: new Map(), typed: undefined,
  heard: new Map([...now.heard ?? [], ...now.page?.omitted ?? [], ...now.page?.jobs ?? [], ...now.answers].map(([id]) => [id, versionOf(now, id)])),
} satisfies Partial<Now>);
