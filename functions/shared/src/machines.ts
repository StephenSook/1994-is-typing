import {
  CreateMicrovmAuthTokenCommand, GetMicrovmCommand, InsufficientCapacityException, LambdaMicrovmsClient, ResourceNotFoundException,
  RunMicrovmCommand, ServiceQuotaExceededException, TerminateMicrovmCommand,
} from '@aws-sdk/client-lambda-microvms';

/** AWS has no room for one more machine now. */
export class NoRoom extends Error {}

export interface Started { id: string; url: string }
export interface Machines {
  /** The same `number` twice gives the same machine, so a lost answer cannot start two. */
  run(number: string, payload: object, seconds: number): Promise<Started>;
  /** False when AWS says that it is over. A sleeping machine is alive: the next request wakes it. */
  alive(id: string): Promise<boolean>;
  stop(id: string): Promise<void>;
  /** A key for the port of the page, and for nothing else. */
  key(id: string, minutes: number): Promise<string>;
  /** Wakes it when it sleeps, and tells it to look at its line. */
  look(machine: Started): Promise<void>;
}

/** The port where a machine speaks with pages. Its hooks have another one, and a key for this port does not open that. */
export const PORT = 8080;
/** A machine that types with no page open looks idle to AWS. So this is far longer than any job (spike 2b). */
const IDLE = 15 * 60;

export function machinesOnAws(image: string, region: string, client = new LambdaMicrovmsClient({ region }), ask: typeof fetch = fetch): Machines {
  const network = (name: string) => [`arn:aws:lambda:${region}:aws:network-connector:aws-network-connector:${name}`];
  const key: Machines['key'] = async (id, minutes) => {
    const { authToken } = await client.send(new CreateMicrovmAuthTokenCommand({ microvmIdentifier: id, expirationInMinutes: minutes, allowedPorts: [{ port: PORT }] }));
    const token = authToken?.['X-aws-proxy-auth'];
    if (!token) throw Error('AWS gave no key');
    return token;
  };
  return {
    key,
    async run(number, payload, seconds) {
      try {
        const got = await client.send(new RunMicrovmCommand({
          imageIdentifier: image, clientToken: number, runHookPayload: JSON.stringify(payload), maximumDurationInSeconds: seconds,
          ingressNetworkConnectors: network('HTTP_INGRESS'), egressNetworkConnectors: network('INTERNET_EGRESS'),
          idlePolicy: { autoResumeEnabled: true, maxIdleDurationSeconds: IDLE, suspendedDurationSeconds: seconds },
        }));
        if (!got.microvmId || !got.endpoint) throw Error('AWS gave no machine');
        return { id: got.microvmId, url: got.endpoint };
      } catch (e) {
        if (e instanceof ServiceQuotaExceededException || e instanceof InsufficientCapacityException) throw new NoRoom();
        throw e;
      }
    },
    async alive(id) {
      try {
        const { state } = await client.send(new GetMicrovmCommand({ microvmIdentifier: id }));
        return state !== 'TERMINATED' && state !== 'TERMINATING';
      } catch (e) {
        if (e instanceof ResourceNotFoundException) return false;
        throw e;
      }
    },
    async stop(id) {
      try {
        await client.send(new TerminateMicrovmCommand({ microvmIdentifier: id }));
      } catch (e) {
        if (!(e instanceof ResourceNotFoundException)) throw e;
      }
    },
    async look({ id, url }) {
      const r = await ask(`https://${url.replace(/^https:\/\//, '')}/look`, {
        method: 'POST', headers: { 'X-aws-proxy-auth': await key(id, 1), 'X-aws-proxy-port': String(PORT) }, signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw Error('the machine did not hear');
    },
  };
}
