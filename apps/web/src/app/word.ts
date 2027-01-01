import type { JobInSnapshot } from '@1994/contract';
import { resultOf, type Result } from '../phone/says';
import { told, type Now } from './now';

/** The one word for a job. The phone, the desk and every list ask here, so they can never say two things about one entry. */
export const wordOf = (job: JobInSnapshot, now: Now): Result => (now.page ? resultOf(job, now.page, told(now)) : 'refreshing');
