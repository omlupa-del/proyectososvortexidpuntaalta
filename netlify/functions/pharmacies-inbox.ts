import { getStore } from '@netlify/blobs';
import {
  ColegioInboxState,
  maskEmailAddress,
  parseColegioWebhookPayload,
  safeStringEquals,
  scanYahooImapForColegio,
  verifyNetlifyAdminPin
} from '../../server/colegioInbox';

const STORE_NAME = 'vortex-colegio-inbox';
const STATE_KEY = 'colegio-inbox-state';

let memoryFallbackState: ColegioInboxState = {
  processedIds: [],
  draft: null
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

async function loadInboxState(): Promise<ColegioInboxState> {
  try {
    const store = getStore(STORE_NAME);
    const data = (await store.get(STATE_KEY, { type: 'json' })) as Partial<ColegioInboxState> | null;
    if (data && typeof data === 'object') {
      const normalized: ColegioInboxState = {
        lastCheckedAt: typeof data.lastCheckedAt === 'string' ? data.lastCheckedAt : undefined,
        lastError: typeof data.lastError === 'string' ? data.lastError : undefined,
        processedIds: Array.isArray(data.processedIds) ? data.processedIds.slice(-80) : [],
        draft: data.draft || null
      };
      memoryFallbackState = normalized;
      return normalized;
    }
  } catch {
    // Graceful fallback if Netlify Blobs is unavailable in local emulator
  }
  return memoryFallbackState;
}

async function saveInboxState(state: ColegioInboxState): Promise<void> {
  memoryFallbackState = state;
  try {
    const store = getStore(STORE_NAME);
    await store.setJSON(STATE_KEY, state);
  } catch {
    // Graceful fallback if Netlify Blobs is unavailable in local emulator
  }
}

async function isAuthorizedAdminRequest(req: Request, body?: Record<string, unknown>): Promise<boolean> {
  const headerPin = String(req.headers.get('x-admin-pin') || '').trim();
  const bodyPin = typeof body?.currentAdminPin === 'string' ? body.currentAdminPin.trim() : '';
  const candidate = headerPin || bodyPin;
  if (!candidate) return false;
  return verifyNetlifyAdminPin(candidate);
}

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');

  // GET /api/pharmacies/colegio-inbox
  if (req.method === 'GET' && path.endsWith('/colegio-inbox')) {
    if (!(await isAuthorizedAdminRequest(req))) {
      return jsonResponse({ error: 'PIN de administrador requerido.' }, 401);
    }

    const state = await loadInboxState();
    const user = (process.env.YAHOO_IMAP_USER || '').trim();
    const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();

    return jsonResponse({
      success: true,
      configured: Boolean(user && pass),
      maskedEmail: user ? maskEmailAddress(user) : '',
      webhookConfigured: Boolean((process.env.COLEGIO_WEBHOOK_SECRET || '').trim()),
      checking: false,
      lastCheckedAt: state.lastCheckedAt || null,
      lastError: state.lastError || null,
      draft: state.draft
    });
  }

  // POST /api/pharmacies/colegio-inbox/check
  if (req.method === 'POST' && path.endsWith('/colegio-inbox/check')) {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }

    if (!(await isAuthorizedAdminRequest(req, body))) {
      return jsonResponse({ error: 'PIN de administrador requerido.' }, 401);
    }

    const user = (process.env.YAHOO_IMAP_USER || '').trim();
    const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();
    if (!user || !pass) {
      return jsonResponse(
        {
          success: false,
          configured: false,
          error:
            'Faltan YAHOO_IMAP_USER y YAHOO_IMAP_APP_PASSWORD en las variables de entorno de Netlify (o usá el Webhook de Make/Zapier).'
        },
        400
      );
    }

    const currentState = await loadInboxState();
    const forceReparse = Boolean(body.forceReparse);
    const result = await scanYahooImapForColegio(currentState, forceReparse);
    await saveInboxState(result.state);

    return jsonResponse({
      success: !result.error,
      configured: true,
      maskedEmail: maskEmailAddress(user),
      foundNew: result.foundNew,
      lastCheckedAt: result.state.lastCheckedAt || null,
      lastError: result.state.lastError || null,
      draft: result.state.draft
    });
  }

  // POST /api/pharmacies/colegio-inbox/resolve
  if (req.method === 'POST' && path.endsWith('/colegio-inbox/resolve')) {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Formato JSON inválido.' }, 400);
    }

    if (!(await isAuthorizedAdminRequest(req, body))) {
      return jsonResponse({ error: 'PIN de administrador requerido.' }, 401);
    }

    const status = String(body.status || '').trim();
    if (status !== 'applied' && status !== 'dismissed') {
      return jsonResponse({ error: 'Estado inválido (se espera "applied" o "dismissed").' }, 400);
    }

    const state = await loadInboxState();
    if (state.draft) {
      state.draft = {
        ...state.draft,
        status
      };
      if (!state.processedIds.includes(state.draft.id)) {
        state.processedIds = [...state.processedIds.slice(-79), state.draft.id];
      }
      await saveInboxState(state);
    }

    return jsonResponse({ success: true, draft: state.draft });
  }

  // POST /api/pharmacies/colegio-webhook
  if (req.method === 'POST' && path.endsWith('/colegio-webhook')) {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Formato JSON inválido en el webhook.' }, 400);
    }

    const configuredSecret = (process.env.COLEGIO_WEBHOOK_SECRET || '').trim();
    const headerSecret = String(req.headers.get('x-webhook-secret') || '').trim();
    const authHeader = String(req.headers.get('authorization') || '').trim();
    const bearerSecret = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const querySecret = String(url.searchParams.get('secret') || '').trim();
    const providedSecret = headerSecret || bearerSecret || querySecret;

    const authorizedBySecret = Boolean(
      configuredSecret && providedSecret && safeStringEquals(providedSecret, configuredSecret)
    );
    const authorizedByAdminPin = !authorizedBySecret && (await isAuthorizedAdminRequest(req, body));

    if (!authorizedBySecret && !authorizedByAdminPin) {
      return jsonResponse({ error: 'Token webhook o PIN de administrador inválido.' }, 401);
    }

    const parsed = parseColegioWebhookPayload(body);
    if (!parsed.ok) {
      return jsonResponse({ error: parsed.error }, 400);
    }

    const state = await loadInboxState();
    state.draft = parsed.draft;
    state.lastCheckedAt = new Date().toISOString();
    state.lastError = undefined;
    if (!state.processedIds.includes(parsed.draft.id)) {
      state.processedIds = [...state.processedIds.slice(-79), parsed.draft.id];
    }
    await saveInboxState(state);

    return jsonResponse({
      success: true,
      draft: {
        id: parsed.draft.id,
        detectedMonth: parsed.draft.detectedMonth,
        detectedYear: parsed.draft.detectedYear,
        matchedCount: parsed.draft.matchedCount,
        status: parsed.draft.status
      }
    });
  }

  return jsonResponse({ error: 'Ruta de farmacias no encontrada.' }, 404);
};

export const config = {
  path: '/api/pharmacies/*'
};
