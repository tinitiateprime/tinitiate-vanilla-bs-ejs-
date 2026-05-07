const express = require('express');
const { fromRoot } = require('./paths');

const app = express();
const DEFAULT_PORT = 3000;
const rawPort = process.env.PORT || DEFAULT_PORT;
const PORT = Number(rawPort);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`Invalid PORT "${rawPort}". Use a number between 1 and 65535.`);
  process.exit(1);
}

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(fromRoot('public')));

// ─── View Engine ──────────────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', fromRoot('views'));

// ─── Routes ───────────────────────────────────────────────────────────────────
const pagesRouter = require('./routes/pages');
const apiRouter   = require('./routes/api');

app.use('/', pagesRouter);
app.use('/api', apiRouter);

// ─── 404 ──────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).render('index');
});

// ─── Start ────────────────────────────────────────────────────────────────────
function startServer(port = PORT) {
  const server = app.listen(port);

  server.on('listening', () => {
    console.log(`\n  `);
    console.log(`     MINI WEBSITE BUILDER — RUNNING     `);
    console.log(`     http://localhost:${port}           `);
    console.log(`  \n`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use.`);
      console.error('Stop the process using it, or run with another port:');
      console.error('  $env:PORT=3002; npm run dev');
      process.exit(1);
    }

    throw error;
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = app;


