import { spawn } from 'node:child_process';
const children = [spawn(process.execPath, ['--env-file-if-exists=.env', 'server/server.js'], {
  stdio: 'inherit'
}), spawn('npm', ['run', 'dev:client'], {
  stdio: 'inherit'
})];
let closing = false;
function close(code) {
  if (closing) return;
  closing = true;
  children.forEach(p => p.kill());
  process.exit(code);
}
children.forEach(p => p.on('exit', code => close(code ?? 0)));
process.on('SIGINT', () => close(0));
process.on('SIGTERM', () => close(0));
