import express from 'express';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { api } from './routes/api.js';
export const app = express();
app.disable('x-powered-by');
app.use('/api', express.json({
  limit: '24kb'
}), api, (_req, res) => res.status(404).json({
  error: 'Unknown API route.'
}));
const dist = fileURLToPath(new URL('../client/dist', import.meta.url));
if (existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status === 500) console.error('API request failed:', error.name);
  res.status(status).json({
    error: status === 500 ? 'Unable to complete the request.' : error.message
  });
});
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4000);
  const server = app.listen(port, error => { if (!error) console.log('Light Is Like Water API on http://localhost:' + port); });
  server.on('error', e => {
    console.error('API listener:', e.message);
    process.exitCode = 1;
  });
  if (process.env.MONGODB_URI && process.env.JWT_SECRET?.length >= 32) {
    mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 4500
    }).then(() => console.log('Cloud saves connected')).catch(() => console.warn('MongoDB unavailable. Guest progress remains local.'));
  } else console.log('Guest mode. Set MONGODB_URI and JWT_SECRET to enable cloud saves.');
  const shutdown = () => server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
