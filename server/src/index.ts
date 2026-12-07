import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { initDatabase } from './db/mysql.js';
import { apiRouter } from './routes/api.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRouter);
  return app;
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('/index.ts') || process.argv[1].endsWith('/index.js'));

if (isDirectExecution) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();

  initDatabase().finally(() => {
    app.listen(port, () => {
      console.log(`[1% Better API] Listening on http://localhost:${port}`);
    });
  });
}
