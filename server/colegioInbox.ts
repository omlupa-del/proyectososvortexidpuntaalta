import crypto from 'crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import {
  parseColegioDutyRoster,
  detectMonthYearFromEmailText,
  stripHtmlToStructuredText,
  isColegioPharmacyEmail
} from '../src/data/colegioParser';

export interface ColegioDraftPayload {
  id: string;
  source: 'yahoo_imap' | 'webhook';
  sender: string;
  subject: string;
  receivedAt: string;
  rawText: string;
  detectedMonth: number;
  detectedYear: number;
  parsedSchedule: Record<string, string[]>;
  matchedCount: number;
  unrecognizedCount: number;
  hasPdfAttachment?: boolean;
  attachmentNote?: string;
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: string;
}

export interface ColegioInboxState {
  lastCheckedAt?: string;
  lastError?: string;
  processedIds: string[];
  draft: ColegioDraftPayload | null;
}

const FIRESTORE_PROJECT_ID = 'gen-lang-client-0623444490';
const FIRESTORE_DATABASE_ID = 'ai-studio-remixvortexidpun-03af746e-a47e-49b8-b1b3-4676ce1f40e0';
const DEFAULT_PIN_SHA256 = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4'; // SHA-256('1234')

export function safeStringEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim()).digest('hex');
}

export function maskEmailAddress(email: string): string {
  const clean = (email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  return `${local.slice(0, 2)}***${domain}`;
}

export function buildColegioDraft(params: {
  id: string;
  source: 'yahoo_imap' | 'webhook';
  sender: string;
  subject: string;
  receivedAt: string;
  rawText: string;
  rawHtml?: string;
  hasPdfAttachment?: boolean;
  attachmentNote?: string;
}): ColegioDraftPayload {
  const htmlConverted = params.rawHtml ? stripHtmlToStructuredText(params.rawHtml) : '';
  const textCandidate = (params.rawText || '').trim();
  const combinedRaw =
    textCandidate.length >= 40
      ? textCandidate
      : htmlConverted || textCandidate || params.subject || '';
  const safeRawText = combinedRaw.slice(0, 100_000);

  const refDate = new Date(params.receivedAt);
  const validRefDate = Number.isNaN(refDate.getTime()) ? new Date() : refDate;
  const { month, year } = detectMonthYearFromEmailText(params.subject, safeRawText, validRefDate);
  const parsed = parseColegioDutyRoster(safeRawText, year, month);

  return {
    id: params.id.slice(0, 140),
    source: params.source,
    sender: params.sender.slice(0, 180),
    subject: params.subject.slice(0, 240),
    receivedAt: params.receivedAt,
    rawText: safeRawText,
    detectedMonth: month,
    detectedYear: year,
    parsedSchedule: parsed.schedule,
    matchedCount: parsed.matchedCount,
    unrecognizedCount: parsed.unrecognizedLines.length,
    hasPdfAttachment: Boolean(params.hasPdfAttachment),
    attachmentNote: params.attachmentNote,
    status: 'pending',
    createdAt: new Date().toISOString()
  };
}

export function parseColegioWebhookPayload(body: Record<string, unknown>): {
  ok: true;
  draft: ColegioDraftPayload;
} | {
  ok: false;
  error: string;
} {
  const senderCandidate =
    body.sender ?? body.from ?? body.fromEmail ?? body.fromAddress ?? 'Colegio Farmacéutico';
  const subjectCandidate =
    body.subject ?? body.title ?? body.asunto ?? 'Circular Farmacias de Turno';
  const rawTextCandidate =
    body.text ?? body.body ?? body.plain ?? body.content ?? body.texto ?? '';
  const rawHtmlCandidate =
    body.html ?? body.bodyHtml ?? body.htmlBody ?? '';
  const rawDateCandidate = body.receivedAt ?? body.date ?? body.fecha;
  const rawIdCandidate = body.id ?? body.messageId;

  const sender = String(senderCandidate || 'Colegio Farmacéutico').trim();
  const subject = String(subjectCandidate || 'Circular Farmacias de Turno').trim();
  const rawText = typeof rawTextCandidate === 'string' ? rawTextCandidate : '';
  const rawHtml = typeof rawHtmlCandidate === 'string' ? rawHtmlCandidate : undefined;
  const receivedAt =
    typeof rawDateCandidate === 'string' && !Number.isNaN(Date.parse(rawDateCandidate))
      ? new Date(rawDateCandidate).toISOString()
      : new Date().toISOString();

  if (!rawText.trim() && !rawHtml?.trim()) {
    return { ok: false, error: 'Falta el contenido del correo (text, body o html).' };
  }

  const id = String(rawIdCandidate || `webhook-${Date.now()}`).trim();
  const draft = buildColegioDraft({
    id,
    source: 'webhook',
    sender,
    subject,
    receivedAt,
    rawText,
    rawHtml
  });

  return { ok: true, draft };
}

export async function scanYahooImapForColegio(
  currentState: ColegioInboxState,
  forceReparse = false
): Promise<{
  checked: boolean;
  foundNew: boolean;
  error?: string;
  state: ColegioInboxState;
}> {
  const user = (process.env.YAHOO_IMAP_USER || '').trim();
  const pass = (process.env.YAHOO_IMAP_APP_PASSWORD || '').trim();
  const customFilter = (process.env.COLEGIO_EMAIL_FILTER || '').trim();

  if (!user || !pass) {
    return { checked: false, foundNew: false, state: currentState };
  }

  const nextState: ColegioInboxState = {
    lastCheckedAt: currentState.lastCheckedAt,
    lastError: currentState.lastError,
    processedIds: Array.isArray(currentState.processedIds) ? [...currentState.processedIds] : [],
    draft: currentState.draft || null
  };

  const client = new ImapFlow({
    host: 'imap.mail.yahoo.com',
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    let foundNew = false;

    try {
      const sinceDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
      const uids = await client.search({ since: sinceDate }, { uid: true });
      const recentUids = Array.isArray(uids) ? uids.slice(-30).reverse() : [];

      for (const uid of recentUids) {
        const msg = await client.fetchOne(uid, { source: true, uid: true, envelope: true }, { uid: true });
        if (!msg || !msg.source) continue;

        const parsedMail = await simpleParser(msg.source);
        const sender =
          parsedMail.from?.text ||
          (msg.envelope?.from?.[0]?.address ? String(msg.envelope.from[0].address) : 'Remitente desconocido');
        const subject = String(parsedMail.subject || msg.envelope?.subject || 'Sin asunto').trim();
        const messageId = String(parsedMail.messageId || `yahoo-uid-${uid}`).trim();

        const textAttachments = (parsedMail.attachments || [])
          .filter((att) => {
            const mime = (att.contentType || '').toLowerCase();
            const fname = (att.filename || '').toLowerCase();
            return mime.startsWith('text/') || fname.endsWith('.txt') || fname.endsWith('.csv');
          })
          .map((att) => att.content?.toString('utf-8') || '')
          .filter(Boolean)
          .join('\n');

        const hasPdf = (parsedMail.attachments || []).some((att) => {
          const mime = (att.contentType || '').toLowerCase();
          const fname = (att.filename || '').toLowerCase();
          return mime.includes('pdf') || fname.endsWith('.pdf') || mime.startsWith('image/');
        });

        const plainBody = [
          parsedMail.text || '',
          parsedMail.html ? stripHtmlToStructuredText(String(parsedMail.html)) : '',
          textAttachments
        ]
          .filter(Boolean)
          .join('\n');

        if (!isColegioPharmacyEmail(sender, subject, plainBody, customFilter)) {
          continue;
        }

        if (!forceReparse && nextState.processedIds.includes(messageId)) {
          break;
        }

        const receivedAt = parsedMail.date ? parsedMail.date.toISOString() : new Date().toISOString();
        const draft = buildColegioDraft({
          id: messageId,
          source: 'yahoo_imap',
          sender,
          subject,
          receivedAt,
          rawText: [parsedMail.text || '', textAttachments].filter(Boolean).join('\n'),
          rawHtml: typeof parsedMail.html === 'string' ? parsedMail.html : undefined,
          hasPdfAttachment: hasPdf,
          attachmentNote: hasPdf
            ? 'Este correo incluye un adjunto PDF o imagen. Si no detecta todos los días automáticamente, abrí el adjunto en tu Yahoo y pegá su texto aquí.'
            : undefined
        });

        nextState.draft = draft;
        if (!nextState.processedIds.includes(messageId)) {
          nextState.processedIds = [...nextState.processedIds.slice(-79), messageId];
        }
        foundNew = true;
        break;
      }
    } finally {
      lock.release();
    }

    nextState.lastCheckedAt = new Date().toISOString();
    nextState.lastError = undefined;
    return { checked: true, foundNew, state: nextState };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err || 'Error de conexión IMAP');
    const friendlyError =
      /auth|login|invalid credentials|a00|bad/i.test(rawMsg)
        ? 'Yahoo rechazó el acceso IMAP. Verificá usar una "Contraseña de aplicación" generada en Seguridad de tu cuenta Yahoo (no tu clave habitual).'
        : `No se pudo conectar a Yahoo Mail (${rawMsg.slice(0, 120)}).`;
    nextState.lastCheckedAt = new Date().toISOString();
    nextState.lastError = friendlyError;
    return { checked: false, foundNew: false, error: friendlyError, state: nextState };
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function verifyNetlifyAdminPin(candidatePin: string): Promise<boolean> {
  const clean = candidatePin.trim();
  if (!clean) return false;

  const envPin = (process.env.ADMIN_PIN || '').trim();
  if (envPin && safeStringEquals(clean, envPin)) {
    return true;
  }

  const candidateHash = sha256Hex(clean);
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/systemSettings/public`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const doc = (await res.json()) as {
        fields?: Record<string, { stringValue?: string }>;
      };
      const storedHash = doc?.fields?.adminPinHash?.stringValue?.trim().toLowerCase();
      if (storedHash && /^[a-f0-9]{64}$/.test(storedHash)) {
        return safeStringEquals(candidateHash, storedHash);
      }
    }
  } catch {
    // fallback below
  }

  return safeStringEquals(candidateHash, DEFAULT_PIN_SHA256);
}
