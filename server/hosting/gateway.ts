import express from 'express';
import {
  buildSupabaseStoragePublicUrl,
  SUPABASE_HOSTING_BUCKET,
} from './adapters';
import {
  findProjectBySlug,
  getDeploymentById,
  loadDeploymentArtifactBundle,
} from './store';

const SUPABASE_BASE_URL = (
  process.env.SUPABASE_URL?.trim() || 'https://qmgewvlufdezdtcmvudj.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_IUM8aHgeC1vEC2icBp5S0Q_oQMoErDH';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/;
const UUID_OR_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8',
};

function inferContentType(relPath: string, fallbackMime?: string): string {
  const lower = relPath.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = lower.slice(dotIdx);
    if (MIME_MAP[ext]) return MIME_MAP[ext];
  }
  return fallbackMime || 'application/octet-stream';
}

function sanitizeRelativeAssetPath(rawSubpath: string): string | null {
  if (!rawSubpath) return '';
  let decoded = rawSubpath;
  try {
    decoded = decodeURIComponent(rawSubpath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const trimmed = decoded.replace(/^\/+/, '');
  if (!trimmed) return '';
  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return null;
    }
  }
  return segments.join('/');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderGatewayStatusHtml(params: {
  status: number;
  title: string;
  message: string;
  slug?: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)} · OneWall Edge</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #faf7f8;
      color: #1c1014;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #09090b; color: #f4f4f5; }
      .card { background: #18181b; border-color: rgba(255,255,255,0.1); }
      .muted { color: #a1a1aa; }
    }
    .card {
      max-width: 440px;
      width: 100%;
      padding: 28px;
      border-radius: 16px;
      background: #ffffff;
      border: 1px solid rgba(136,19,55,0.16);
      box-shadow: 0 12px 32px rgba(28,16,20,0.06);
    }
    .code { font-size: 12px; font-weight: 700; color: #881337; letter-spacing: 0.04em; margin: 0 0 8px; }
    h1 { margin: 0 0 8px; font-size: 20px; line-height: 1.3; }
    .muted { margin: 0 0 18px; font-size: 14px; line-height: 1.55; color: #5c434b; }
    .link {
      display: inline-flex;
      align-items: center;
      padding: 9px 14px;
      border-radius: 10px;
      background: #881337;
      color: #fff;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="card">
    <p class="code">HTTP ${params.status}${params.slug ? ` · ${escapeHtml(params.slug)}.onewall.online` : ''}</p>
    <h1>${escapeHtml(params.title)}</h1>
    <p class="muted">${escapeHtml(params.message)}</p>
    <a class="link" href="/">Back to OneWall</a>
  </main>
</body>
</html>`;
}

function injectBaseHrefForHtml(htmlBuffer: Buffer, mountBasePath: string): Buffer {
  const html = htmlBuffer.toString('utf8');
  if (/<base\s+[^>]*href=/i.test(html)) {
    return htmlBuffer;
  }
  const safeHref = mountBasePath.endsWith('/') ? mountBasePath : `${mountBasePath}/`;
  const baseTag = `<base href="${escapeHtml(safeHref)}" />`;
  let rewritten = html;
  if (/<head[^>]*>/i.test(rewritten)) {
    rewritten = rewritten.replace(/<head([^>]*)>/i, `<head$1>\n  ${baseTag}`);
  } else {
    rewritten = `${baseTag}\n${rewritten}`;
  }
  return Buffer.from(rewritten, 'utf8');
}

interface GatewayProjectMeta {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  status: string;
  is_published: boolean;
  active_deployment_id: string | null;
  moderation_reason: string | null;
  framework: string;
}

async function resolveProjectForGateway(slug: string): Promise<GatewayProjectMeta | null> {
  const local = findProjectBySlug(slug);
  if (local) {
    return {
      id: local.id,
      user_id: local.user_id,
      slug: local.slug,
      name: local.name,
      status: local.status,
      is_published: local.is_published ?? Boolean(local.production_url),
      active_deployment_id: local.active_deployment_id,
      moderation_reason: local.moderation_reason,
      framework: local.framework,
    };
  }

  // Fallback to Supabase REST if running after stateless restart or deployed via Edge Function
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bearer = serviceKey || SUPABASE_ANON_KEY;
  try {
    const res = await fetch(
      `${SUPABASE_BASE_URL}/rest/v1/hosted_projects?slug=eq.${encodeURIComponent(slug)}&select=id,user_id,slug,name,status,is_published,production_url,active_deployment_id,moderation_reason,framework&limit=1`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${bearer}`,
        },
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    const row = rows?.[0];
    if (!row || typeof row.id !== 'string') return null;
    return {
      id: row.id,
      user_id: String(row.user_id || ''),
      slug: String(row.slug || slug),
      name: String(row.name || slug),
      status: String(row.status || 'active'),
      is_published:
        typeof row.is_published === 'boolean' ? row.is_published : Boolean(row.production_url),
      active_deployment_id:
        typeof row.active_deployment_id === 'string' ? row.active_deployment_id : null,
      moderation_reason:
        typeof row.moderation_reason === 'string' ? row.moderation_reason : null,
      framework: String(row.framework || 'static'),
    };
  } catch {
    return null;
  }
}

async function fetchStorageObjectBytes(objectPath: string): Promise<{
  bytes: Buffer;
  contentType: string;
} | null> {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const targetUrl = serviceKey
    ? `${SUPABASE_BASE_URL}/storage/v1/object/${SUPABASE_HOSTING_BUCKET}/${objectPath
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/')}`
    : buildSupabaseStoragePublicUrl(objectPath);

  const headers: Record<string, string> = {};
  if (serviceKey) {
    headers.apikey = SUPABASE_ANON_KEY;
    headers.Authorization = `Bearer ${serviceKey}`;
  }

  try {
    const res = await fetch(targetUrl, { headers });
    if (!res.ok) return null;
    const arrBuf = await res.arrayBuffer();
    return {
      bytes: Buffer.from(arrBuf),
      contentType: inferContentType(
        objectPath,
        res.headers.get('content-type') || undefined,
      ),
    };
  } catch {
    return null;
  }
}

function buildAssetCandidateList(relPath: string, hasExtension: boolean): string[] {
  if (!relPath) {
    return ['index.html', 'index.htm'];
  }
  const candidates = [relPath];
  if (!hasExtension) {
    candidates.push(`${relPath}/index.html`, `${relPath}.html`, 'index.html');
  }
  return candidates;
}

export function createHostingGatewayRouter(deps?: {
  onHit?: (projectId: string) => void;
}): express.Router {
  const router = express.Router();

  const handleServeRequest = async (
    req: express.Request,
    res: express.Response,
    opts: { slug: string; deploymentId?: string; rawAssetPath: string },
  ) => {
    const cleanSlug = opts.slug.trim().toLowerCase();
    if (!SLUG_RE.test(cleanSlug)) {
      return res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 404,
            title: 'Invalid Website Address',
            message: 'The requested OneWall site address is not valid.',
          }),
        );
    }

    if (opts.deploymentId && !UUID_OR_ID_RE.test(opts.deploymentId)) {
      return res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 404,
            title: 'Deployment Not Found',
            message: 'The requested preview deployment could not be found.',
            slug: cleanSlug,
          }),
        );
    }

    const sanitizedPath = sanitizeRelativeAssetPath(opts.rawAssetPath);
    if (sanitizedPath === null) {
      return res
        .status(400)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 400,
            title: 'Invalid Asset Path',
            message: 'Path traversal or malformed characters are not allowed.',
            slug: cleanSlug,
          }),
        );
    }

    const project = await resolveProjectForGateway(cleanSlug);
    if (!project) {
      return res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 404,
            title: 'Website Not Found',
            message: `No OneWall website is registered at "${cleanSlug}.onewall.online".`,
            slug: cleanSlug,
          }),
        );
    }

    if (project.status === 'suspended') {
      return res
        .status(403)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 403,
            title: 'Website Suspended',
            message: project.moderation_reason
              ? `This website has been suspended by administration: ${project.moderation_reason}`
              : 'This website has been suspended by administration.',
            slug: cleanSlug,
          }),
        );
    }

    const isPreview = Boolean(opts.deploymentId);
    if (!isPreview && !project.is_published) {
      return res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          renderGatewayStatusHtml({
            status: 404,
            title: 'Website Unpublished',
            message: 'This website is currently in draft mode and is not published publicly.',
            slug: cleanSlug,
          }),
        );
    }

    const mountBasePath = isPreview
      ? `/sites/${cleanSlug}/__preview/${opts.deploymentId}/`
      : `/sites/${cleanSlug}/`;

    // Validate preview deployment ownership if local
    const targetDepId = opts.deploymentId || project.active_deployment_id;
    if (isPreview && opts.deploymentId) {
      const localDep = getDeploymentById(opts.deploymentId);
      if (localDep && localDep.project_id !== project.id) {
        return res.status(404).end();
      }
    }

    const lastSeg = sanitizedPath.split('/').pop() || '';
    const hasExtension = lastSeg.includes('.') && !lastSeg.startsWith('.');
    const candidates = buildAssetCandidateList(sanitizedPath, hasExtension);

    // 1. Check local artifact bundle first (fastest zero-hop delivery)
    if (targetDepId) {
      const bundle = loadDeploymentArtifactBundle(project.id, targetDepId);
      if (bundle && bundle.length > 0) {
        let matched = null;
        for (const candidate of candidates) {
          matched = bundle.find((f) => f.path === candidate) || null;
          if (matched) break;
        }
        // Fallback to any root HTML file when requesting '/'
        if (!matched && !sanitizedPath) {
          matched =
            bundle.find((f) => !f.path.includes('/') && f.path.toLowerCase().endsWith('.html')) ||
            bundle.find((f) => f.path.toLowerCase().endsWith('.html')) ||
            null;
        }
        if (matched) {
          const contentType = inferContentType(matched.path, matched.mimeType);
          res.setHeader('Content-Type', contentType);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=60');
          if (contentType.startsWith('text/html')) {
            deps?.onHit?.(project.id);
            return res.status(200).send(injectBaseHrefForHtml(matched.buffer, mountBasePath));
          }
          return res.status(200).send(matched.buffer);
        }
      }
    }

    // 2. Fallback to durable Supabase Storage directory
    const ownerFolder = project.user_id.replace(/[^a-zA-Z0-9_-]/g, '');
    const storagePrefixes = isPreview && opts.deploymentId
      ? [
          `${ownerFolder}/${cleanSlug}/snapshots/${opts.deploymentId}`,
          `${ownerFolder}/${cleanSlug}/previews/${opts.deploymentId}`,
        ]
      : [
          `${ownerFolder}/${cleanSlug}/production`,
          ...(targetDepId ? [`${ownerFolder}/${cleanSlug}/snapshots/${targetDepId}`] : []),
        ];

    for (const prefix of storagePrefixes) {
      for (const candidate of candidates) {
        const fetched = await fetchStorageObjectBytes(`${prefix}/${candidate}`);
        if (fetched) {
          res.setHeader('Content-Type', fetched.contentType);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=60');
          if (fetched.contentType.startsWith('text/html')) {
            deps?.onHit?.(project.id);
            return res.status(200).send(injectBaseHrefForHtml(fetched.bytes, mountBasePath));
          }
          return res.status(200).send(fetched.bytes);
        }
      }
    }

    return res
      .status(404)
      .type('text/html; charset=utf-8')
      .send(
        renderGatewayStatusHtml({
          status: 404,
          title: 'File Not Found',
          message: `The path "/${sanitizedPath}" was not found in "${project.name}".`,
          slug: cleanSlug,
        }),
      );
  };

  // Redirect bare /sites/:slug and /sites/:slug/__preview/:id to trailing slash
  // so relative links resolve inside the site directory.
  router.get('/sites/:slug', (req, res) => {
    const queryIdx = req.originalUrl.indexOf('?');
    const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
    if (!req.path.endsWith('/')) {
      return res.redirect(302, `/sites/${encodeURIComponent(req.params.slug)}/${qs}`);
    }
    return void handleServeRequest(req, res, {
      slug: req.params.slug,
      rawAssetPath: '',
    });
  });

  router.get('/sites/:slug/__preview/:deploymentId', (req, res) => {
    const queryIdx = req.originalUrl.indexOf('?');
    const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
    if (!req.path.endsWith('/')) {
      return res.redirect(
        302,
        `/sites/${encodeURIComponent(req.params.slug)}/__preview/${encodeURIComponent(req.params.deploymentId)}/${qs}`,
      );
    }
    return void handleServeRequest(req, res, {
      slug: req.params.slug,
      deploymentId: req.params.deploymentId,
      rawAssetPath: '',
    });
  });

  router.get('/sites/:slug/__preview/:deploymentId/*', (req, res) => {
    const rawAssetPath = (req.params as Record<string, string>)[0] || '';
    return void handleServeRequest(req, res, {
      slug: req.params.slug,
      deploymentId: req.params.deploymentId,
      rawAssetPath,
    });
  });

  router.get('/sites/:slug/*', (req, res) => {
    const rawAssetPath = (req.params as Record<string, string>)[0] || '';
    return void handleServeRequest(req, res, {
      slug: req.params.slug,
      rawAssetPath,
    });
  });

  return router;
}
