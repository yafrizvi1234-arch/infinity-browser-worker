import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { visitWithFreshIdentity } from './browserPool.ts';

const app = express();
app.use(express.json({ limit: '1mb' }));

const WORKER_API_KEY = process.env.WORKER_API_KEY?.trim();
const PORT = Number(process.env.PORT || 10000);

app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'infinity-browser-worker' });
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'infinity-browser-worker',
    hasProxyConfig: Boolean(
      process.env.PROXY_HOST &&
        process.env.PROXY_PORT &&
        process.env.PROXY_USERNAME
    ),
    hasGithubToken: Boolean(process.env.GITHUB_TOKEN),
    maxConcurrent: Number(process.env.PROXY_MAX_CONCURRENT ?? '1'),
  });
});

app.post('/visit', async (req: Request, res: Response) => {
  const apiKey = req.headers['x-api-key'];
  if (!WORKER_API_KEY || apiKey !== WORKER_API_KEY) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { targetUrl, countryCode } = (req.body ?? {}) as {
    targetUrl?: unknown;
    countryCode?: unknown;
  };

  if (typeof targetUrl !== 'string' || targetUrl.trim() === '') {
    res.status(400).json({ error: 'targetUrl is required' });
    return;
  }

  try {
    const result = await visitWithFreshIdentity(
      targetUrl.trim(),
      typeof countryCode === 'string' ? countryCode : 'US'
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Visit failed',
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Camoucat Worker listening on http://0.0.0.0:${PORT}`);
});
