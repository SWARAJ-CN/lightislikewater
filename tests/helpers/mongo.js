import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import mongoose from 'mongoose';

export const mongoTestOptions = {
  skip: !process.env.ACTIVITY_TEST_MONGOD && 'Set ACTIVITY_TEST_MONGOD to a local mongod executable.'
};

// The OS assigns the port directly to mongod. Read its readiness message before
// connecting, so parallel test runs cannot accidentally use each other's server.
export async function startTestMongo(t) {
  const directory = await mkdtemp(join(tmpdir(), 'lumen-mongo-'));
  const child = spawn(process.env.ACTIVITY_TEST_MONGOD, [
    '--port', '0', '--bind_ip', '127.0.0.1', '--nounixsocket',
    '--dbpath', directory, '--wiredTigerCacheSizeGB', '0.25'
  ], { stdio: ['ignore', 'pipe', 'ignore'] });
  const closed = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    try {
      await mongoose.disconnect();
    } finally {
      if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await closed;
      await rm(directory, { recursive: true, force: true });
    }
  });

  const log = createInterface({ input: child.stdout });
  let timer;
  const port = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out starting the test mongod.')), 15_000);
    child.once('error', reject);
    child.once('close', code => reject(new Error('Test mongod exited during startup (code ' + code + ').')));
    log.on('line', line => {
      let entry;
      try { entry = JSON.parse(line); } catch { return; }
      if (entry.msg === 'Waiting for connections' && Number.isInteger(entry.attr?.port)) resolve(entry.attr.port);
    });
  }).finally(() => {
    clearTimeout(timer);
    log.close();
    child.stdout.resume();
  });
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/activity_fixture', { serverSelectionTimeoutMS: 3000 });
}
