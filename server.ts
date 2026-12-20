import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { registerApiRoutes } from './src/server/routes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Mount IntelliDesk REST API before frontend static/Vite handlers
  registerApiRoutes(app);

  // Health endpoint without DB probe (keeps scale-to-zero clean)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'IntelliDesk' });
  });

  // Unknown API route returns JSON 404 rather than HTML SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const PORT = Number(process.env.PORT) || 3000;

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IntelliDesk server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IntelliDesk server:', err);
  process.exit(1);
});
