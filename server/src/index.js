import http from 'node:http';
import { config } from './config.js';
import { closeDb, connectDb } from './db.js';
import { createApp } from './app.js';
import { attachSockets } from './socket.js';
import { seedDemo } from './seed.js';

await connectDb();
if (config.demo) await seedDemo();

const server = http.createServer(createApp());
const io = attachSockets(server);
server.listen(config.port, () => console.log(`CollabBoard server is ready on http://localhost:${config.port}`));

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await io.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
