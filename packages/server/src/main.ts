// Development estimate server. Keeps the Anthropic API key on this machine; the phone app
// sends photos here over the local network. Replaced by a hosted function in the Supabase step.
import Anthropic from '@anthropic-ai/sdk';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PILOT_RATE_CARD } from '@kanova/pricing';
import { EstimateError, catalogueFromRateCard, estimateSurfaces } from '@kanova/vision';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
try {
  process.loadEnvFile(path.join(repoRoot, '.env'));
} catch {
  // No .env — rely on the environment.
}

const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY_BYTES = 30 * 1024 * 1024;
const MAX_PHOTOS = 10;
const catalogue = catalogueFromRateCard(PILOT_RATE_CARD);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Photos too large');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
}

/** Body: { photos: string[] } — base64-encoded JPEGs. */
async function handleEstimate(req: IncomingMessage, res: ServerResponse) {
  const body = (await readJson(req)) as { photos?: unknown };
  const photos = body.photos;
  if (!Array.isArray(photos) || photos.length === 0 || !photos.every((p) => typeof p === 'string')) {
    throw new HttpError(400, 'Expected { photos: string[] } with at least one base64 photo');
  }
  if (photos.length > MAX_PHOTOS) throw new HttpError(400, `At most ${MAX_PHOTOS} photos per estimate`);

  const started = Date.now();
  const result = await estimateSurfaces(
    photos.map((p) => Buffer.from(p, 'base64')),
    { catalogue, model: process.env.ESTIMATOR_MODEL },
  );
  console.log(`estimate: ${photos.length} photo(s) → ${result.surfaces.length} surface(s) in ${Date.now() - started} ms`);
  send(res, 200, result);
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true });
    if (req.method === 'POST' && req.url === '/estimate') return await handleEstimate(req, res);
    throw new HttpError(404, 'Not found');
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    if (err instanceof EstimateError) return send(res, 422, { error: err.message });
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('Anthropic API key rejected — check ANTHROPIC_API_KEY in .env');
      return send(res, 502, { error: 'Estimate service is misconfigured' });
    }
    if (err instanceof Anthropic.RateLimitError) return send(res, 503, { error: 'Busy — try again shortly' });
    console.error(err);
    send(res, 500, { error: 'Estimate failed' });
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use — the estimate server is probably already running in another window.`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i!.address}:${PORT}`);
  console.log(`Estimate server listening on port ${PORT}`);
  for (const url of lan) console.log(`  ${url}`);
  if (!process.env.ANTHROPIC_API_KEY) console.warn('Warning: ANTHROPIC_API_KEY is not set');
});
