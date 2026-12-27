const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const app = require('./app');
const connectDB = require('./config/db');
const { ensureInitialSeed } = require('./seed/seedData');
const { initChatSocket } = require('./socket/chatSocket');

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();
    await ensureInitialSeed();
    const server = http.createServer(app);
    initChatSocket(server);
    server.listen(PORT, () => {
      console.log(`[Server] PropVault API & Socket.IO running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Server] Startup failed:', err.message);
    process.exit(1);
  }
}

start();
