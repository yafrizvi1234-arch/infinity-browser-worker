import { launch } from 'cloakbrowser/puppeteer';

const MAX_CONCURRENT = Number(process.env.PROXY_MAX_CONCURRENT ?? '1');

let active = 0;
const queue: Array<() => void> = [];

async function withLimit<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => queue.push(resolve));
  }
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    queue.shift()?.();
  }
}

const PROXY_HOST = process.env.PROXY_HOST ?? '';
const PROXY_PORT = process.env.PROXY_PORT ?? '';
const PROXY_USER = process.env.PROXY_USERNAME ?? '';
const PROXY_PASS = process.env.PROXY_PASSWORD ?? '';

function buildProxyObject() {
  if (!PROXY_HOST || !PROXY_PORT) {
    throw new Error('PROXY_HOST and PROXY_PORT are required.');
  }
  return {
    server: `http://${PROXY_HOST}:${PROXY_PORT}`,
    username: PROXY_USER,
    password: PROXY_PASS,
  };
}

export interface BrowserVisitResult {
  status: 'success' | 'failed';
  httpStatus: number;
  latencyMs: number;
  exitIp: string | null;
  finalUrl: string;
}

export async function visitWithFreshIdentity(
  targetUrl: string,
  _countryCode: string
): Promise<BrowserVisitResult> {
  return withLimit(async () => {
    const started = Date.now();
    let browser: Awaited<ReturnType<typeof launch>> | null = null;

    try {
      const proxy = buildProxyObject();

      browser = await launch({
        proxy,
        geoip: true,
        headless: true,
        humanize: true,
      });

      const page = await browser.newPage();

      await page.setViewport({
        width: 1280 + Math.floor(Math.random() * 200),
        height: 720 + Math.floor(Math.random() * 200),
      });

      const response = await page.goto(targetUrl, {
        waitUntil: 'networkidle2',
        timeout: 45_000,
      });

      const scrollCount = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < scrollCount; i += 1) {
        await page.evaluate(() => window.scrollBy(0, 200 + Math.random() * 400));
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 800));
      }

      let exitIp: string | null = null;
      try {
        await page.goto('https://ipwho.is/', {
          waitUntil: 'domcontentloaded',
          timeout: 15_000,
        });
        const text = await page.evaluate(() => document.body.innerText);
        const parsed = JSON.parse(text) as { ip?: string };
        exitIp = parsed.ip ?? null;
      } catch {
        exitIp = null;
      }

      return {
        status: response?.ok() ? 'success' : 'failed',
        httpStatus: response?.status() ?? 0,
        latencyMs: Date.now() - started,
        exitIp,
        finalUrl: page.url(),
      };
    } catch (err) {
      console.error('[worker] visit failed:', err instanceof Error ? err.message : err);
      return {
        status: 'failed',
        httpStatus: 0,
        latencyMs: Date.now() - started,
        exitIp: null,
        finalUrl: targetUrl,
      };
    } finally {
      try {
        if (browser) await browser.close();
      } catch {
        // ignore
      }
    }
  });
}
