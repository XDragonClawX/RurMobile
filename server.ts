import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const VALID_CATEGORIES = new Set(['bug', 'visual', 'balance', 'text', 'idea']);
const CATEGORY_LABELS: Record<string, string> = {
  bug: 'Fehler / Bug',
  visual: 'Optik / Karte',
  balance: 'Balance / Regeln',
  text: 'Text / Verständnis',
  idea: 'Idee / Wunsch',
};

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(ip) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  // Periodically prune stale buckets to keep memory bounded.
  if (rateBuckets.size > 500) {
    for (const [key, list] of rateBuckets) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) rateBuckets.delete(key);
    }
  }
  return false;
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '[::1]' || h.endsWith('.local')) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function getWebhookUrl(): URL | null {
  const raw = process.env.FEEDBACK_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (isBlockedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getGithubTarget(): { token: string; repo: string } | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  const repo = process.env.GITHUB_REPO?.trim();
  if (!token || !repo) return null;
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repo)) return null;
  return { token, repo };
}

function clampText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, max);
}

function clampNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

type SanitizedContext = {
  source?: string;
  round?: number;
  year?: number;
  season?: string;
  difficulty?: string;
  design?: string;
  overlay?: string;
  wrrl?: number;
  ffh?: number;
  budget?: number;
  waterLevel?: number;
  reservoir?: number;
  factoryMode?: string;
  tile?: string;
  building?: string;
  lastEvent?: string;
  viewport?: string;
};

function sanitizeContext(raw: unknown): SanitizedContext | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  return {
    source: clampText(src.source, 40) || undefined,
    round: clampNum(src.round),
    year: clampNum(src.year),
    season: clampText(src.season, 24) || undefined,
    difficulty: clampText(src.difficulty, 24) || undefined,
    design: clampText(src.design, 24) || undefined,
    overlay: clampText(src.overlay, 24) || undefined,
    wrrl: clampNum(src.wrrl),
    ffh: clampNum(src.ffh),
    budget: clampNum(src.budget),
    waterLevel: clampNum(src.waterLevel),
    reservoir: clampNum(src.reservoir),
    factoryMode: clampText(src.factoryMode, 32) || undefined,
    tile: clampText(src.tile, 80) || undefined,
    building: clampText(src.building, 60) || undefined,
    lastEvent: clampText(src.lastEvent, 60) || undefined,
    viewport: clampText(src.viewport, 40) || undefined,
  };
}

function formatContextLines(ctx: SanitizedContext | null): string[] {
  if (!ctx) return [];
  const lines: string[] = [];
  if (ctx.round !== undefined || ctx.year !== undefined) {
    lines.push(
      `Spielstand: Runde ${ctx.round ?? '?'} · ${ctx.season ?? ''} ${ctx.year ?? ''} (${ctx.difficulty ?? 'unbekannt'})`.trim(),
    );
  }
  if (ctx.wrrl !== undefined || ctx.ffh !== undefined || ctx.budget !== undefined) {
    lines.push(`Werte: WRRL ${ctx.wrrl ?? '?'} % · FFH ${ctx.ffh ?? '?'} % · Budget ${ctx.budget ?? '?'} €`);
  }
  if (ctx.waterLevel !== undefined || ctx.reservoir !== undefined) {
    lines.push(`Wasser: Pegel ${ctx.waterLevel ?? '?'} % · Stausee ${ctx.reservoir ?? '?'} %`);
  }
  if (ctx.factoryMode) lines.push(`Papierfabrik: ${ctx.factoryMode}`);
  if (ctx.tile) lines.push(`Feld: ${ctx.tile}${ctx.building ? ` · ${ctx.building}` : ''}`);
  if (ctx.design || ctx.overlay) {
    lines.push(`Ansicht: ${ctx.design ?? '-'} · Overlay ${ctx.overlay ?? 'none'}`);
  }
  if (ctx.lastEvent) lines.push(`Letztes Ereignis: ${ctx.lastEvent}`);
  if (ctx.viewport) lines.push(`Bildschirm: ${ctx.viewport}`);
  if (ctx.source) lines.push(`Ausgelöst in: ${ctx.source}`);
  return lines;
}

function parseScreenshot(raw: unknown): { mime: 'image/jpeg' | 'image/png'; buffer: Buffer } | null {
  if (typeof raw !== 'string' || !raw) return null;
  if (raw.length > 420_000) return null;
  const match = raw.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1] as 'image/jpeg' | 'image/png';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 300_000) return null;
  return { mime, buffer };
}

async function deliverToWebhook(
  url: URL,
  payload: {
    category: string;
    message: string;
    contact: string;
    context: SanitizedContext | null;
    screenshot: { mime: 'image/jpeg' | 'image/png'; buffer: Buffer } | null;
  },
) {
  const host = url.hostname.toLowerCase();
  const label = CATEGORY_LABELS[payload.category] ?? payload.category;
  const ctxLines = formatContextLines(payload.context);
  const createdAt = new Date().toISOString();

  // Discord Webhook (supports multipart image upload for optional screenshot).
  if (host === 'discord.com' || host === 'discordapp.com' || host.endsWith('.discord.com')) {
    const discordBody = {
      content: `**RurNova Feedback · ${label}**`,
      embeds: [
        {
          description: payload.message,
          color: payload.category === 'bug' ? 0xb8462c : payload.category === 'idea' ? 0x1b738f : 0x4a7a3a,
          fields: [
            ...(payload.contact ? [{ name: 'Kontakt', value: payload.contact, inline: true }] : []),
            ...(ctxLines.length ? [{ name: 'Spielkontext', value: ctxLines.join('\n').slice(0, 1000) }] : []),
          ],
          timestamp: createdAt,
          ...(payload.screenshot ? { image: { url: 'attachment://screenshot.' + (payload.screenshot.mime === 'image/png' ? 'png' : 'jpg') } } : {}),
        },
      ],
    };
    if (payload.screenshot) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify(discordBody));
      const ext = payload.screenshot.mime === 'image/png' ? 'png' : 'jpg';
      const bytes = new Uint8Array(payload.screenshot.buffer);
      form.append('files[0]', new Blob([bytes], { type: payload.screenshot.mime }), `screenshot.${ext}`);
      return fetch(url, { method: 'POST', body: form });
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(discordBody),
    });
  }

  // Slack Incoming Webhook
  if (host === 'hooks.slack.com') {
    const blocks = [
      { type: 'header', text: { type: 'plain_text', text: `RurNova Feedback · ${label}` } },
      { type: 'section', text: { type: 'mrkdwn', text: payload.message } },
      ...(payload.contact
        ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: `*Kontakt:* ${payload.contact}` }] }]
        : []),
      ...(ctxLines.length
        ? [{ type: 'section', text: { type: 'mrkdwn', text: ctxLines.join('\n') } }]
        : []),
      ...(payload.screenshot
        ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: '_Screenshot wurde im Tester-Client angehängt (Slack-Webhook unterstützt keine Direkt-Uploads)._' }] }]
        : []),
    ];
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `RurNova Feedback (${label}): ${payload.message}`,
        blocks,
      }),
    });
  }

  // Generic HTTPS Webhook (Make, n8n, Zapier, custom receiver).
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app: 'RurNova',
      category: payload.category,
      categoryLabel: label,
      message: payload.message,
      contact: payload.contact || undefined,
      context: payload.context ?? undefined,
      hasScreenshot: Boolean(payload.screenshot),
      createdAt,
    }),
  });
}

async function deliverToGithub(
  target: { token: string; repo: string },
  payload: {
    category: string;
    message: string;
    contact: string;
    context: SanitizedContext | null;
    hasScreenshot: boolean;
  },
) {
  const label = CATEGORY_LABELS[payload.category] ?? payload.category;
  const snippet = payload.message.split('\n')[0].slice(0, 72);
  const title = `[Feedback · ${label}] ${snippet}`;
  const ctxLines = formatContextLines(payload.context);
  const body = [
    payload.message,
    '',
    ...(payload.contact ? [`**Kontakt:** ${payload.contact}`, ''] : []),
    ...(ctxLines.length ? ['### Spielkontext', ...ctxLines.map((l) => `- ${l}`), ''] : []),
    ...(payload.hasScreenshot
      ? ['_Hinweis: Der Tester hat ein Kartenbild ausgewählt; für Bild-Uploads bitte einen Discord-Webhook verwenden._']
      : []),
    `_Gesendet am ${new Date().toISOString()}_`,
  ].join('\n');

  return fetch(`https://api.github.com/repos/${target.repo}/issues`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${target.token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'RurNova-Feedback',
    },
    body: JSON.stringify({
      title,
      body,
      labels: ['playtest-feedback', payload.category],
    }),
  });
}

async function start() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '768kb' }));

  app.get('/api/feedback/status', (_req, res) => {
    const webhook = getWebhookUrl();
    const github = getGithubTarget();
    const mode = webhook ? 'webhook' : github ? 'github' : 'none';
    res.json({ configured: mode !== 'none', mode });
  });

  app.post('/api/feedback', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Ungültige Anfrage.' });
      return;
    }
    // Silent honeypot check for automated spam bots.
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      res.status(200).json({ ok: true });
      return;
    }

    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({
        ok: false,
        error: 'Bitte warte kurz, bevor du eine weitere Rückmeldung sendest.',
      });
      return;
    }

    const category = typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
      ? body.category
      : '';
    const message = clampText(body.message, 1500);
    const contact = clampText(body.contact, 120);
    if (!category || message.length < 3) {
      res.status(400).json({
        ok: false,
        error: 'Bitte wähle eine Kategorie und schreibe eine kurze Anmerkung.',
      });
      return;
    }

    const context = body.includeContext === false ? null : sanitizeContext(body.context);
    const screenshot = parseScreenshot(body.screenshot);

    const webhook = getWebhookUrl();
    const github = getGithubTarget();
    if (!webhook && !github) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Direktversand ist noch nicht eingerichtet.',
      });
      return;
    }

    try {
      const response = webhook
        ? await deliverToWebhook(webhook, { category, message, contact, context, screenshot })
        : await deliverToGithub(github!, {
            category,
            message,
            contact,
            context,
            hasScreenshot: Boolean(screenshot),
          });

      if (!response.ok) {
        console.error(`Feedback delivery rejected with HTTP ${response.status}`);
        res.status(502).json({
          ok: false,
          error: 'Die Rückmeldung konnte gerade nicht zugestellt werden.',
        });
        return;
      }

      res.status(200).json({ ok: true });
    } catch {
      console.error('Feedback delivery network error');
      res.status(502).json({
        ok: false,
        error: 'Die Weiterleitung ist vorübergehend nicht erreichbar.',
      });
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RurNova server listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'unknown error');
  process.exit(1);
});
