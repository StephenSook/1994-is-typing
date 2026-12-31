import { ClientMessage, DoorAnswer, LiveEvent, type Door } from '@1994/contract';
import { initial, receive, reconnect, type Page } from './store';

type Socket = Pick<WebSocket, 'onmessage' | 'onclose' | 'onerror' | 'send' | 'close'>;
type SocketClass = new (url: string, protocols?: string | string[]) => Socket;

interface Options {
  shopId: string;
  door: () => Promise<DoorAnswer>;
  Socket: SocketClass;
  clock: { now: () => number; later: (ms: number, run: () => Promise<void>) => () => void };
  onPage?: (page: Page) => void;
  onSource?: (source: DoorAnswer['source']) => void;
  onError?: (error: unknown) => void;
  connect?: (Socket: SocketClass, door: Door) => Socket;
}

function parse(data: unknown) {
  if (typeof data !== 'string') return;
  try {
    return LiveEvent.safeParse(JSON.parse(data)).data;
  } catch {
    return;
  }
}

export function live(options: Options) {
  const { clock, Socket } = options;
  let page = initial(options.shopId);
  let socket: Socket | undefined;
  let closed = false;
  let failures = 0;
  let badMessages = 0;
  let cancel: (() => void) | undefined;
  let generation = 0;

  function update(next: Page) {
    page = next;
    options.onPage?.(page);
  }

  function disconnect() {
    generation++;
    cancel?.();
    cancel = undefined;
    const old = socket;
    socket = undefined;
    old?.close();
  }

  function schedule(ms: number) {
    const id = generation;
    cancel = clock.later(ms, async () => {
      if (id === generation && !closed) await open();
    });
  }

  function retry() {
    disconnect();
    update(reconnect(page));
    if (!closed) schedule(Math.min(30000, 500 * 2 ** failures++));
  }

  function message(current: Socket, data: unknown) {
    const event = parse(data);
    if (!event || event.shopId !== options.shopId) {
      badMessages++;
      return;
    }
    const requested = page.needFullScreen && page.seq !== 0;
    const next = receive(page, event, clock.now());
    if (next === page) return;
    update(next);
    if (socket !== current) return;
    // The first message on every new connection is a snapshot. There is no request for one.
    if (next.needSnapshot) return retry();
    if (event.t === 'snapshot') failures = 0;
    if (next.needFullScreen && !requested) {
      try {
        current.send(JSON.stringify(ClientMessage.parse({ t: 'need_full_screen' })));
      } catch {
        retry();
      }
    }
  }

  async function open() {
    disconnect();
    const id = generation;
    if (page.seq) update(reconnect(page));
    try {
      const answer = DoorAnswer.parse(await options.door());
      if (closed || id !== generation) return;
      options.onSource?.(answer.source);
      if (closed) return;
      if (answer.source === 'practice') return;
      if (answer.source !== 'aws') return schedule(answer.retryAfterSeconds * 1000);
      const endsAt = Date.parse(answer.endsAt);
      const remaining = endsAt - clock.now();
      if (remaining <= 0) return retry();
      // Keep the token out of URLs. The machine lane can supply its negotiated handshake.
      const current = options.connect?.(Socket, answer) ?? new Socket(answer.url, answer.token);
      socket = current;
      current.onmessage = e => {
        if (socket !== current) return;
        // A sleeping phone may receive buffered messages before the renewal timer runs.
        if (clock.now() >= endsAt) return retry();
        message(current, e.data);
      };
      current.onclose = current.onerror = () => { if (socket === current) retry(); };
      schedule(remaining - Math.min(30000, remaining / 2));
    } catch (error) {
      if (closed || id !== generation) return;
      retry();
      options.onError?.(error);
    }
  }

  return {
    ready: open(),
    get page() { return page; },
    get badMessages() { return badMessages; },
    close() {
      closed = true;
      disconnect();
    },
  };
}
