// A very small WebSocket server: text messages, ping, close. Only for tests.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export interface Socket { send(text: string): void; close(): void }
interface Heard { onText: (text: string) => void; onClose: () => void }

function frame(code: number, body: Buffer): Buffer {
  const { length } = body;
  if (length < 126) return Buffer.concat([Buffer.from([0x80 | code, length]), body]);
  if (length < 65536) return Buffer.concat([Buffer.from([0x80 | code, 126, length >> 8, length & 255]), body]);
  const head = Buffer.alloc(10);
  head[0] = 0x80 | code;
  head[1] = 127;
  head.writeBigUInt64BE(BigInt(length), 2);
  return Buffer.concat([head, body]);
}

/** Says yes to a page. `protocol` is the one name the server chose from the page's list. */
export function accept(request: IncomingMessage, stream: Duplex, protocol: string, heard: Heard): Socket {
  const key = createHash('sha1').update(String(request.headers['sec-websocket-key']) + MAGIC).digest('base64');
  stream.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\nSec-WebSocket-Protocol: ${protocol}\r\n\r\n`);
  let rest = Buffer.alloc(0);
  let open = true;
  const end = () => { if (open) { open = false; heard.onClose(); } stream.destroy(); };
  stream.on('close', end).on('error', end);
  stream.on('data', (part: Buffer) => {
    rest = Buffer.concat([rest, part]);
    for (;;) {
      if (rest.length < 2) return;
      const code = rest[0]! & 15;
      let length = rest[1]! & 127;
      let at = 2;
      if (length === 126) { if (rest.length < 4) return; length = rest.readUInt16BE(2); at = 4; }
      else if (length === 127) { if (rest.length < 10) return; length = Number(rest.readBigUInt64BE(2)); at = 10; }
      if (rest.length < at + 4 + length) return;
      const mask = rest.subarray(at, at + 4);
      const body = Buffer.from(rest.subarray(at + 4, at + 4 + length)).map((b, i) => b ^ mask[i & 3]!);
      rest = rest.subarray(at + 4 + length);
      if (code === 8) return end();
      if (code === 9) stream.write(frame(10, Buffer.from(body)));
      if (code === 1) heard.onText(Buffer.from(body).toString('utf8'));
    }
  });
  return {
    send(text) { if (open) stream.write(frame(1, Buffer.from(text))); },
    close() { if (open) { stream.write(frame(8, Buffer.alloc(0))); end(); } },
  };
}
