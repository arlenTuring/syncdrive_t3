import assert from 'node:assert/strict';
import * as net from 'node:net';
import { test } from 'node:test';
import { parseProbePorts, probePorts } from './port-probe';

test('外部埠探測：埠清單要合法、有人聽是 open、沒人聽是 closed', async () => {
  assert.deepEqual(parseProbePorts('80,80,3100'), [80, 3100]);
  assert.equal(parseProbePorts(''), null);
  assert.equal(parseProbePorts('0,70000'), null);
  assert.equal(parseProbePorts(Array.from({ length: 33 }, (_, i) => i + 1).join(',')), null);

  const server = net.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const open = (server.address() as net.AddressInfo).port;
  const closed = await new Promise<number>((r) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => r(p));
    });
  });
  const result = await probePorts('127.0.0.1', [open, closed]);
  server.close();
  assert.deepEqual(result.results.map((r) => r.state), ['open', 'closed']);
});
