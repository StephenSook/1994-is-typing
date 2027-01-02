import { ClientMessage, DoorAnswer, type Door, type Key } from '@1994/contract';
import { CLOCK_EVERY, HERE_EVERY, LOST_AFTER, PICTURE_IN } from './clocks';
import { hear } from './hear';
import { doubtful, emptied } from './page';
import { initial, lost as shaken, receive, reconnect, signalAge, type Page } from './store';
import { waitAfter } from './wait';

/** After a look away of this length the browser may have dropped messages, also when the socket still looks open. */
const SHORT_LOOK = 5000;
/** A browser takes a wait of more than about 25 days for no wait at all. */
const LONGEST = 3600000;

type Socket = Pick<WebSocket, 'onmessage' | 'onclose' | 'onerror' | 'send' | 'close'>;
type SocketClass = new (url: string, protocols?: string | string[]) => Socket;

interface Options {
  shopId: string;
  /** What an earlier line of the same shop knew. An older picture is then not believed. */
  known?: Page;
  door: () => Promise<DoorAnswer>;
  Socket: SocketClass;
  /** `now` is the time of day of this device, and can be wrong by years. `steady` only goes forward, also when somebody sets the clock: with it the page measures
   *  how long nobody spoke. `server` is the time at the shop, as far as it said it. */
  clock: { now: () => number; steady?: () => number; server?: () => number | undefined; later: (ms: number, run: () => Promise<void>) => () => void };
  onPage?: (page: Page) => void;
  onDoor?: (answer: DoorAnswer) => void;
  onError?: (error: unknown) => void;
  connect?: (Socket: SocketClass, door: Door) => Socket;
  /** Is the page on the screen? A hidden page says nothing and does not come back by itself, so the machine may sleep. */
  sight?: { seen: () => boolean; watch: (changed: () => void) => () => void };
}

const ownSight: NonNullable<Options['sight']> = {
  seen: () => document.visibilityState === 'visible',
  watch(changed) {
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  },
};

/** AWS reads the key and the port from the socket's protocol list, so neither is ever in an address or a log. */
function open8080(Socket: SocketClass, { url, token, port }: Door) {
  return new Socket(url, ['lambda-microvms', `lambda-microvms.authentication.${token}`, `lambda-microvms.port.${port}`]);
}

export function live(options: Options) {
  const { clock, Socket, sight = ownSight } = options;
  const steady = clock.steady ?? clock.now;
  let page = options.known?.shopId === options.shopId ? options.known : initial(options.shopId);
  let socket: Socket | undefined;
  let closed = false;
  let failures = 0;
  let badMessages = 0;
  let cancel: (() => void) | undefined;
  let generation = 0;
  let cancelConnect: (() => void) | undefined;
  let cancelHere: (() => void) | undefined;
  let cancelLook: (() => void) | undefined;
  let resting = false; // hidden with no socket: wait until somebody looks
  let away: number | undefined; // since when nobody looks
  let askedFullScreen = false;
  let cancelAsk: (() => void) | undefined; // set while a new snapshot is on its way
  let awaited: number | undefined; // since when a picture is on its way, by the clock: a timer sleeps with the device
  let lease = 0;
  let pressed = 0;
  let trying = false;

  function update(next: Page) {
    page = next;
    options.onPage?.(page);
  }

  function disconnect() {
    generation++;
    trying = false;
    cancel?.();
    cancelAsk?.();
    cancelConnect?.();
    cancelHere?.();
    cancelLook?.();
    cancel = cancelAsk = cancelConnect = cancelHere = cancelLook = awaited = undefined;
    askedFullScreen = false;
    const old = socket;
    socket = undefined;
    old?.close();
  }

  function schedule(ms: number) {
    const id = generation;
    const until = steady() + ms;
    cancel = clock.later(Math.min(ms, LONGEST), async () => {
      if (id !== generation || closed) return;
      if (ms > LONGEST && steady() < until) schedule(until - steady());
      else await open();
    });
  }

  function retry() {
    const had = !!socket;
    disconnect();
    update(reconnect(page, had));
    if (!closed) schedule(waitAfter(failures++));
  }

  /** It said nothing for so long, or its picture takes so long, that nobody can say what became of it. */
  const mute = () => (!!page.seq && (signalAge(page, steady()) ?? 0) >= LOST_AFTER) || (awaited !== undefined && steady() - awaited >= PICTURE_IN);

  /** With a line there is always this clock. It is the one that gives a silent line up. */
  function look() {
    const id = generation;
    cancelLook = clock.later(CLOCK_EVERY, async () => {
      if (id !== generation || closed) return;
      if (mute()) retry(); else look();
    });
  }

  /** false = it did not go out. A dead line starts again by itself. */
  function send(message: ClientMessage) {
    if (!socket) return false;
    try {
      socket.send(JSON.stringify(ClientMessage.parse(message)));
      return true;
    } catch {
      retry();
      return false;
    }
  }

  function sayHere() {
    cancelHere?.();
    const id = generation;
    cancelHere = clock.later(HERE_EVERY, async () => {
      if (id !== generation || closed) return;
      if (!sight.seen() || send({ t: 'here' })) sayHere();
    });
  }

  const unwatch = sight.watch(() => {
    if (closed) return;
    if (!sight.seen()) { away ??= steady(); return; }
    const slept = away !== undefined && steady() - away > SHORT_LOOK;
    away = undefined;
    if (resting) {
      failures = 0;
      void open();
    } else if (mute()) {
      // Nobody can say what became of that line meanwhile. A new one brings its own picture.
      failures = 0;
      retry();
    } else if (page.seq && send({ t: 'here' })) {
      sayHere();
      // Nothing old is shown as the present until the machine has told it all again.
      if (slept) { update(doubtful(page)); askSnapshot(); }
    }
  });

  function askSnapshot() {
    if (cancelAsk || !send({ t: 'need_snapshot' })) return;
    const id = generation;
    awaited = steady();
    cancelAsk = clock.later(PICTURE_IN, async () => { if (id === generation && !closed) retry(); });
  }

  function message(current: Socket, data: unknown) {
    const { event, unread, lost } = { event: undefined, unread: undefined, lost: undefined, ...hear(data, page) };
    if (!event || unread) badMessages++;
    if (lost) {
      // What it said can be anything, so nothing good is said any more until the machine has told it all again.
      update(doubtful(shaken(page)));
      if (socket === current) askSnapshot();
      return;
    }
    if (!event) return;
    // It was made for what this person could see before, so it says nothing, and its line is given up.
    if (event.t === 'snapshot' && event.rightsVersion < page.rights) return retry();
    const next = receive(page, event, steady(), unread);
    if (next === page) return;
    update(next);
    if (socket !== current) return;
    // A machine that is going down cannot answer. Ask the door for the next one.
    if (event.t === 'power' && event.state !== 'on') return retry();
    if (next.needSnapshot) return askSnapshot();
    if (event.t === 'snapshot') {
      failures = 0;
      cancelAsk?.();
      cancelConnect?.();
      cancelAsk = cancelConnect = awaited = undefined;
      sayHere();
    }
    if (!next.needFullScreen) askedFullScreen = false;
    else if (!askedFullScreen) askedFullScreen = send({ t: 'need_full_screen' });
  }

  async function open() {
    disconnect();
    const id = generation;
    if (page.seq) update(reconnect(page));
    resting = !sight.seen();
    if (resting) return;
    trying = true;
    try {
      const door = DoorAnswer.parse(await options.door());
      if (closed || id !== generation) return;
      // First this line lets go, and then the page is told.
      if (door.source === 'aws' && door.sees !== page.sees) page = (page.sees ?? 'everything') === door.sees ? { ...page, sees: door.sees } : emptied(page, { sees: door.sees });
      options.onDoor?.(door);
      if (closed || door.source === 'practice' || door.source === 'old_pc' || door.source === 'old_app') return;
      if (door.source !== 'aws') return schedule(door.retryAfterSeconds * 1000);
      const time = clock.server?.();
      let remaining = Date.parse(door.endsAt) - (time ?? clock.now());
      if (remaining <= 0) {
        if (time !== undefined) return retry();
        // Only the date of this device says so. The door has just opened, so it is tried, and the machine itself closes the line when it is over.
        remaining = Infinity;
      }
      const from = steady();
      const current = (options.connect ?? open8080)(Socket, door);
      socket = current;
      awaited = steady();
      current.onmessage = e => {
        if (socket !== current) return;
        // A sleeping phone may receive buffered messages before the renewal timer runs.
        if (steady() - from >= remaining || mute()) return retry();
        message(current, e.data);
      };
      current.onclose = current.onerror = () => { if (socket === current) retry(); };
      if (remaining < Infinity) schedule(remaining - Math.min(30000, remaining / 2));
      look();
      cancelConnect = clock.later(PICTURE_IN, async () => {
        if (socket === current && cancelConnect) retry();
      });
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
    send,
    /** What the shop gave goes, because nobody could confirm the right to see it. The next picture brings it back. */
    letGo() { page = emptied(page); },
    /** True from the question at the door until the first picture, or until the next wait. */
    get opening() { return trying && !page.live; },
    /** The network is back. What was said meanwhile is lost, also when the socket still looks open, so the machine tells it all again. */
    back() { if (socket && page.needSnapshot) askSnapshot(); },
    /** The database said something about a job. */
    change(run: (page: Page) => Page) {
      // A device that slept can hear the database before its clocks.
      if (socket && mute()) retry();
      const next = run(page);
      if (next === page) return;
      const more = page.rights && next.rights > page.rights;
      update(next);
      // What this line says is for what this person could see before. So one new line opens, and that one is left alone until its first picture.
      if (more && socket) void open();
    },
    /** One key for the old program. Only the person who holds the keyboard has a lease, and each press has its number. */
    press(press: Key) {
      const { keyboard } = page;
      if (keyboard?.holder !== 'person' || !keyboard.mine) return false;
      if (keyboard.lease !== lease) [lease, pressed] = [keyboard.lease, 0];
      return send({ t: 'press', jobId: keyboard.jobId, lease, n: ++pressed, press });
    },
    /** True: a line was there, and it ends now. */
    close() {
      const had = !!socket;
      closed = true;
      unwatch();
      disconnect();
      return had;
    },
  };
}
