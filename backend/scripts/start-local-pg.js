const net = require('net');
const path = require('path');
const fs = require('fs');
const EmbeddedPostgres = require('embedded-postgres').default || require('embedded-postgres');

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(600);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function startLocalPostgres({ keepAlive = true } = {}) {
  const port = 5432;
  const alreadyRunning = await isPortOpen('127.0.0.1', port);
  if (alreadyRunning) {
    console.log('PostgreSQL is already running on 127.0.0.1:5432.');
    return null;
  }

  const dataDir = path.resolve(__dirname, '../.pgdata');
  const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'stylehub',
    password: 'stylehub_dev_password',
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8'],
    onLog: () => {}
  });

  if (!isInitialized) {
    console.log('Initializing local PostgreSQL cluster in backend/.pgdata ...');
    await pg.initialise();
  }

  console.log('Starting local PostgreSQL on port 5432...');
  await pg.start();

  try {
    await pg.createDatabase('stylehub');
    console.log('Created PostgreSQL database "stylehub".');
  } catch (_err) {
    // Database already exists
  }

  console.log('Local PostgreSQL ready: postgresql://stylehub:stylehub_dev_password@localhost:5432/stylehub?schema=public');

  if (keepAlive) {
    const shutdown = async () => {
      console.log('Stopping local PostgreSQL...');
      await pg.stop();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }

  return pg;
}

if (require.main === module) {
  startLocalPostgres({ keepAlive: true }).catch((err) => {
    console.error('Failed to start local PostgreSQL:', err);
    process.exit(1);
  });
}

module.exports = { startLocalPostgres, isPortOpen };
