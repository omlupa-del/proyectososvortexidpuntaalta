import crypto from 'crypto';

export interface MercadoPagoStatus {
  configured: boolean;
  mode: 'production' | 'sandbox' | 'unconfigured';
  webhookSecretConfigured: boolean;
}

export interface AuthoritativeBillingConfig {
  monthlyFee: number;
  membershipTitle: string;
  billingDescription: string;
}

const FIRESTORE_PROJECT_ID = 'gen-lang-client-0623444490';
const FIRESTORE_DATABASE_ID = 'ai-studio-remixvortexidpun-03af746e-a47e-49b8-b1b3-4676ce1f40e0';
const PUBLIC_FALLBACK_ORIGIN = 'https://proyectososvortexid.netlify.app';

export function getMercadoPagoAccessToken(): string {
  return (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
}

export function getMercadoPagoConfigStatus(): MercadoPagoStatus {
  const token = getMercadoPagoAccessToken();
  const webhookSecret = (process.env.MERCADOPAGO_WEBHOOK_SECRET || '').trim();
  if (!token) {
    return {
      configured: false,
      mode: 'unconfigured',
      webhookSecretConfigured: Boolean(webhookSecret)
    };
  }
  return {
    configured: true,
    mode: token.startsWith('TEST-') ? 'sandbox' : 'production',
    webhookSecretConfigured: Boolean(webhookSecret)
  };
}

export function sanitizeReturnOrigin(rawOrigin?: string): string {
  const candidates = [rawOrigin, process.env.APP_URL, PUBLIC_FALLBACK_ORIGIN];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'string') continue;
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === 'https:') {
        return parsed.origin;
      }
      if (
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return parsed.origin;
      }
    } catch {
      // try next candidate
    }
  }
  return PUBLIC_FALLBACK_ORIGIN;
}

export async function fetchAuthoritativeBillingConfig(
  localOverride?: Partial<AuthoritativeBillingConfig>
): Promise<AuthoritativeBillingConfig> {
  const fallback: AuthoritativeBillingConfig = {
    monthlyFee:
      typeof localOverride?.monthlyFee === 'number' && localOverride.monthlyFee >= 100
        ? Math.round(localOverride.monthlyFee)
        : 3000,
    membershipTitle:
      (localOverride?.membershipTitle || '').trim() || 'Membresía Oficial Vortex ID · Punta Alta',
    billingDescription:
      (localOverride?.billingDescription || '').trim() ||
      'Activación automática de Ficha Médica SOS, QR HD para pantalla bloqueada y soporte local.'
  };

  if (typeof localOverride?.monthlyFee === 'number' && localOverride.monthlyFee >= 100) {
    return fallback;
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/systemSettings/public`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return fallback;
    const doc = (await res.json()) as {
      fields?: Record<string, { integerValue?: string; doubleValue?: number; stringValue?: string }>;
    };
    const fields = doc?.fields;
    if (!fields) return fallback;

    const rawFee = fields.monthlyFee?.integerValue ?? fields.monthlyFee?.doubleValue;
    const parsedFee = Number(rawFee);
    const title = fields.membershipTitle?.stringValue?.trim();
    const desc = fields.billingDescription?.stringValue?.trim();

    return {
      monthlyFee: Number.isFinite(parsedFee) && parsedFee >= 100 ? Math.round(parsedFee) : fallback.monthlyFee,
      membershipTitle: title || fallback.membershipTitle,
      billingDescription: desc || fallback.billingDescription
    };
  } catch {
    return fallback;
  }
}

export async function createMercadoPagoPreference(params: {
  holderName?: string;
  dni?: string;
  phone?: string;
  returnOrigin?: string;
  billingConfig?: Partial<AuthoritativeBillingConfig>;
}): Promise<
  | {
      ok: true;
      preferenceId: string;
      initPoint: string;
      externalReference: string;
      amount: number;
      mode: 'production' | 'sandbox';
    }
  | {
      ok: false;
      status: number;
      error: string;
    }
> {
  const accessToken = getMercadoPagoAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      status: 503,
      error:
        'El cobro automático con Mercado Pago aún no está activado en el servidor (falta MERCADOPAGO_ACCESS_TOKEN). Podés abonar por Alias + WhatsApp mientras tanto.'
    };
  }

  const billing = await fetchAuthoritativeBillingConfig(params.billingConfig);
  const safeOrigin = sanitizeReturnOrigin(params.returnOrigin);
  const holderName = String(params.holderName || '').trim().slice(0, 100);
  const dni = String(params.dni || '').trim().slice(0, 24);
  const phone = String(params.phone || '').trim().slice(0, 32);

  const externalReference = `vortex_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const successUrl = `${safeOrigin}/?mp_return=1&mp_status=approved&ref=${encodeURIComponent(externalReference)}`;
  const pendingUrl = `${safeOrigin}/?mp_return=1&mp_status=pending&ref=${encodeURIComponent(externalReference)}`;
  const failureUrl = `${safeOrigin}/?mp_return=1&mp_status=failure&ref=${encodeURIComponent(externalReference)}`;

  const canUseAutoReturn = safeOrigin.startsWith('https://');
  const canUseWebhook =
    safeOrigin.startsWith('https://') &&
    !safeOrigin.includes('localhost') &&
    !safeOrigin.includes('127.0.0.1');

  const bodyPayload: Record<string, unknown> = {
    items: [
      {
        id: 'vortex-id-membership',
        title: billing.membershipTitle.slice(0, 120),
        description: billing.billingDescription.slice(0, 250),
        category_id: 'services',
        quantity: 1,
        currency_id: 'ARS',
        unit_price: billing.monthlyFee
      }
    ],
    external_reference: externalReference,
    statement_descriptor: 'VORTEX ID PA',
    back_urls: {
      success: successUrl,
      pending: pendingUrl,
      failure: failureUrl
    },
    ...(canUseAutoReturn ? { auto_return: 'approved' } : {}),
    ...(canUseWebhook ? { notification_url: `${safeOrigin}/api/payments/mercadopago/webhook` } : {}),
    metadata: {
      app: 'vortex-id-punta-alta',
      holder_name: holderName,
      dni,
      phone,
      expected_amount: billing.monthlyFee
    }
  };

  try {
    const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(10000)
    });

    const data = (await mpRes.json().catch(() => ({}))) as {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
      message?: string;
      error?: string;
    };

    if (!mpRes.ok || !data?.id || (!data.init_point && !data.sandbox_init_point)) {
      return {
        ok: false,
        status: mpRes.status >= 400 && mpRes.status < 500 ? 400 : 502,
        error:
          data?.message ||
          'Mercado Pago rechazó la creación del link de cobro. Verificá que tu Access Token sea válido.'
      };
    }

    const isSandbox = accessToken.startsWith('TEST-');
    const initPoint = isSandbox
      ? data.sandbox_init_point || data.init_point!
      : data.init_point || data.sandbox_init_point!;

    return {
      ok: true,
      preferenceId: String(data.id),
      initPoint,
      externalReference,
      amount: billing.monthlyFee,
      mode: isSandbox ? 'sandbox' : 'production'
    };
  } catch {
    return {
      ok: false,
      status: 504,
      error: 'No se pudo conectar con Mercado Pago en este momento. Intentá de nuevo en unos segundos.'
    };
  }
}

export interface VerifiedPaymentResult {
  ok: true;
  verified: true;
  paymentId: string;
  status: 'approved';
  amount: number;
  externalReference: string;
  payerName: string;
  payerEmail: string;
  holderName: string;
  dni: string;
  phone: string;
  approvedAt: string;
}

export interface UnverifiedPaymentResult {
  ok: true;
  verified: false;
  pending: boolean;
  status: string;
  statusDetail: string;
  error: string;
}

export interface VerifyPaymentErrorResult {
  ok: false;
  status: number;
  error: string;
}

export async function verifyMercadoPagoPayment(params: {
  paymentId: string;
  externalReference?: string;
  holderName?: string;
  dni?: string;
  phone?: string;
  billingConfig?: Partial<AuthoritativeBillingConfig>;
}): Promise<VerifiedPaymentResult | UnverifiedPaymentResult | VerifyPaymentErrorResult> {
  const accessToken = getMercadoPagoAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      status: 503,
      error: 'Mercado Pago no está configurado en el servidor (falta MERCADOPAGO_ACCESS_TOKEN).'
    };
  }

  const cleanPaymentId = String(params.paymentId || '').trim();
  if (!/^\d{5,20}$/.test(cleanPaymentId)) {
    return {
      ok: false,
      status: 400,
      error: 'Número de operación inválido (debe contener solo dígitos).'
    };
  }

  const cleanRef = String(params.externalReference || '').trim();
  if (cleanRef && !/^[a-zA-Z0-9_-]{4,80}$/.test(cleanRef)) {
    return {
      ok: false,
      status: 400,
      error: 'Referencia externa inválida.'
    };
  }

  const billing = await fetchAuthoritativeBillingConfig(params.billingConfig);

  try {
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(cleanPaymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(10000)
      }
    );

    if (mpRes.status === 404) {
      return {
        ok: false,
        status: 404,
        error: 'No encontramos esa operación en Mercado Pago. Verificá el número de comprobante.'
      };
    }

    if (!mpRes.ok) {
      return {
        ok: false,
        status: 502,
        error: 'No se pudo consultar el estado del pago en Mercado Pago.'
      };
    }

    const mpData = (await mpRes.json()) as {
      id?: number | string;
      status?: string;
      status_detail?: string;
      currency_id?: string;
      transaction_amount?: number;
      external_reference?: string;
      date_approved?: string;
      payer?: {
        first_name?: string;
        last_name?: string;
        email?: string;
      };
      metadata?: {
        app?: string;
        holder_name?: string;
        dni?: string;
        phone?: string;
      };
    };

    const mpExternalRef = String(mpData?.external_reference || '').trim();
    if (!mpExternalRef.startsWith('vortex_')) {
      return {
        ok: false,
        status: 403,
        error: 'Este número de operación no corresponde a una membresía de Vortex ID.'
      };
    }

    if (cleanRef && mpExternalRef !== cleanRef) {
      return {
        ok: false,
        status: 403,
        error: 'La operación no coincide con la sesión de pago iniciada.'
      };
    }

    const status = String(mpData.status || 'unknown');
    const statusDetail = String(mpData.status_detail || '');

    if (status === 'pending' || status === 'in_process' || status === 'authorized') {
      return {
        ok: true,
        verified: false,
        pending: true,
        status,
        statusDetail,
        error:
          'Tu pago está en proceso de acreditación en Mercado Pago. Apenas se apruebe, validalo con el N° de operación.'
      };
    }

    if (status !== 'approved') {
      return {
        ok: true,
        verified: false,
        pending: false,
        status,
        statusDetail,
        error: 'El pago no fue aprobado en Mercado Pago. Intentá nuevamente o aboná por Alias.'
      };
    }

    const paidAmount = Number(mpData.transaction_amount || 0);
    const minAcceptedAmount = Math.max(100, Math.floor(billing.monthlyFee * 0.95));
    if (mpData.currency_id !== 'ARS' || !Number.isFinite(paidAmount) || paidAmount < minAcceptedAmount) {
      return {
        ok: false,
        status: 403,
        error: 'El monto abonado no cubre el valor de la membresía mensual vigente.'
      };
    }

    const payerFullName = [mpData.payer?.first_name, mpData.payer?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();
    const payerEmail = String(mpData.payer?.email || '').trim().slice(0, 120);
    const resolvedHolder =
      String(params.holderName || mpData.metadata?.holder_name || payerFullName || '').trim().slice(0, 100);
    const resolvedDni = String(params.dni || mpData.metadata?.dni || '').trim().slice(0, 24);
    const resolvedPhone = String(params.phone || mpData.metadata?.phone || '').trim().slice(0, 32);

    return {
      ok: true,
      verified: true,
      paymentId: String(mpData.id || cleanPaymentId),
      status: 'approved',
      amount: paidAmount,
      externalReference: mpExternalRef,
      payerName: payerFullName || resolvedHolder || payerEmail || 'Mercado Pago',
      payerEmail,
      holderName: resolvedHolder,
      dni: resolvedDni,
      phone: resolvedPhone,
      approvedAt: mpData.date_approved || new Date().toISOString()
    };
  } catch {
    return {
      ok: false,
      status: 504,
      error: 'Se agotó el tiempo de respuesta de Mercado Pago al validar el pago.'
    };
  }
}

export function verifyMercadoPagoWebhookSignature(params: {
  xSignature: string;
  xRequestId: string;
  dataId: string;
}): boolean {
  const secret = (process.env.MERCADOPAGO_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    // Signature secret is optional; caller always verifies payment truth against MP API directly.
    return true;
  }

  const rawSig = String(params.xSignature || '').trim();
  if (!rawSig) return false;

  let ts = '';
  let v1 = '';
  for (const part of rawSig.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k === 'ts') ts = v || '';
    if (k === 'v1') v1 = v || '';
  }
  if (!ts || !v1) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId};ts:${ts};`;
  const computedHex = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  try {
    const a = Buffer.from(computedHex, 'hex');
    const b = Buffer.from(v1, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
