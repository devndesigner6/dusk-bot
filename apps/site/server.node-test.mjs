// node --test apps/site/server.node-test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';

test('a path too long for the disk is a 404, and the site keeps answering', async (t) => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['server.js', 'landing'], { cwd: new URL('.', import.meta.url), env: { ...process.env, PORT: String(port), MONGODB_URI: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => server.kill());
  await new Promise((resolve) => server.stdout.once('data', resolve));
  const base = `http://127.0.0.1:${port}`;
  for (const name of ['a'.repeat(300), `${'a/'.repeat(600)}x`, 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616'.repeat(6)]) {
    const answer = await fetch(`${base}/landing/art/logos/${encodeURIComponent(name)}`);
    assert.equal(answer.status, 404);
  }
  assert.equal(server.exitCode, null);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
});
