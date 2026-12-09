import {
  getMercadoPagoConfigStatus,
  createMercadoPagoPreference,
  createMercadoPagoSubscription,
  verifyMercadoPagoPayment,
  verifyMercadoPagoSubscription,
  verifyMercadoPagoAuthorizedPayment,
  verifyMercadoPagoWebhookSignature,
  fetchAuthoritativeBillingConfig
} from '../../server/mercadoPago';

const jsonResponse = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const pathSegments = url.pathname.split('/').filter(Boolean);
  const lastSegment = pathSegments[pathSegments.length - 1] || '';
  const action = (url.searchParams.get('action') || lastSegment).toLowerCase();

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  // GET /api/payments/mercadopago/status
  if (req.method === 'GET' && action === 'status') {
    const status = getMercadoPagoConfigStatus();
    const billing = await fetchAuthoritativeBillingConfig();
    return jsonResponse({
      success: true,
      ...status,
      monthlyFee: billing.monthlyFee
    });
  }

  // POST /api/payments/mercadopago/create-preference
  if (req.method === 'POST' && action === 'create-preference') {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ success: false, error: 'Formato JSON inválido.' }, 400);
    }

    const result = await createMercadoPagoPreference({
      holderName: typeof body.holderName === 'string' ? body.holderName : '',
      dni: typeof body.dni === 'string' ? body.dni : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      returnOrigin: typeof body.returnOrigin === 'string' ? body.returnOrigin : url.origin
    });

    if (!result.ok) {
      return jsonResponse({ success: false, error: result.error }, result.status);
    }
    return jsonResponse({
      success: true,
      preferenceId: result.preferenceId,
      initPoint: result.initPoint,
      externalReference: result.externalReference,
      amount: result.amount,
      mode: result.mode
    });
  }

  // POST /api/payments/mercadopago/create-subscription (Débito Automático Mensual)
  if (req.method === 'POST' && action === 'create-subscription') {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ success: false, error: 'Formato JSON inválido.' }, 400);
    }

    const result = await createMercadoPagoSubscription({
      payerEmail: typeof body.payerEmail === 'string' ? body.payerEmail : '',
      holderName: typeof body.holderName === 'string' ? body.holderName : '',
      dni: typeof body.dni === 'string' ? body.dni : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      returnOrigin: typeof body.returnOrigin === 'string' ? body.returnOrigin : url.origin
    });

    if (!result.ok) {
      return jsonResponse({ success: false, error: result.error }, result.status);
    }
    return jsonResponse({
      success: true,
      preapprovalId: result.preapprovalId,
      initPoint: result.initPoint,
      externalReference: result.externalReference,
      amount: result.amount,
      payerEmail: result.payerEmail,
      mode: result.mode
    });
  }

  // POST /api/payments/mercadopago/verify
  if (req.method === 'POST' && action === 'verify') {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ success: false, verified: false, error: 'Formato JSON inválido.' }, 400);
    }

    const paymentId =
      typeof body.paymentId === 'string' || typeof body.paymentId === 'number'
        ? String(body.paymentId)
        : '';

    const result = await verifyMercadoPagoPayment({
      paymentId,
      externalReference: typeof body.externalReference === 'string' ? body.externalReference : undefined,
      holderName: typeof body.holderName === 'string' ? body.holderName : undefined,
      dni: typeof body.dni === 'string' ? body.dni : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined
    });

    if (!result.ok) {
      return jsonResponse({ success: false, verified: false, error: result.error }, result.status);
    }
    if (!result.verified) {
      return jsonResponse({
        success: true,
        verified: false,
        pending: result.pending,
        status: result.status,
        error: result.error
      });
    }

    return jsonResponse({
      success: true,
      verified: true,
      paymentId: result.paymentId,
      amount: result.amount,
      payerName: result.payerName,
      holderName: result.holderName,
      dni: result.dni,
      phone: result.phone,
      approvedAt: result.approvedAt
    });
  }

  // POST /api/payments/mercadopago/verify-subscription
  if (req.method === 'POST' && action === 'verify-subscription') {
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ success: false, verified: false, error: 'Formato JSON inválido.' }, 400);
    }

    const preapprovalId = typeof body.preapprovalId === 'string' ? body.preapprovalId : '';
    const result = await verifyMercadoPagoSubscription({
      preapprovalId,
      externalReference: typeof body.externalReference === 'string' ? body.externalReference : undefined,
      holderName: typeof body.holderName === 'string' ? body.holderName : undefined,
      dni: typeof body.dni === 'string' ? body.dni : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined
    });

    if (!result.ok) {
      return jsonResponse({ success: false, verified: false, error: result.error }, result.status);
    }
    if (!result.verified) {
      return jsonResponse({
        success: true,
        verified: false,
        pending: result.pending,
        status: result.status,
        error: result.error
      });
    }

    return jsonResponse({
      success: true,
      verified: true,
      subscriptionId: result.subscriptionId,
      amount: result.amount,
      payerEmail: result.payerEmail,
      holderName: result.holderName,
      dni: result.dni,
      phone: result.phone,
      nextPaymentDate: result.nextPaymentDate,
      approvedAt: result.approvedAt
    });
  }

  // POST /api/payments/mercadopago/webhook
  if (req.method === 'POST' && action === 'webhook') {
    let body: {
      type?: string;
      topic?: string;
      data?: { id?: string | number };
      id?: string | number;
    } = {};
    try {
      body = (await req.json()) as typeof body;
    } catch {
      body = {};
    }

    const topic = String(
      url.searchParams.get('type') ||
        url.searchParams.get('topic') ||
        body.type ||
        body.topic ||
        ''
    )
      .trim()
      .toLowerCase();
    const dataId = String(
      url.searchParams.get('data.id') || url.searchParams.get('id') || body.data?.id || body.id || ''
    ).trim();

    if (!dataId || !/^[a-zA-Z0-9_-]{5,64}$/.test(dataId)) {
      return jsonResponse({ received: true, ignored: true });
    }

    const sigOk = verifyMercadoPagoWebhookSignature({
      xSignature: req.headers.get('x-signature') || '',
      xRequestId: req.headers.get('x-request-id') || '',
      dataId
    });
    if (!sigOk) {
      return jsonResponse({ error: 'Firma webhook inválida.' }, 401);
    }

    if (topic === 'subscription_preapproval' || topic === 'preapproval') {
      const subRes = await verifyMercadoPagoSubscription({ preapprovalId: dataId });
      return jsonResponse({ received: true, verified: subRes.ok && subRes.verified });
    }

    if (topic === 'subscription_authorized_payment') {
      const authRes = await verifyMercadoPagoAuthorizedPayment({ authorizedPaymentId: dataId });
      return jsonResponse({ received: true, verified: authRes.ok && authRes.verified });
    }

    if (topic && topic !== 'payment') {
      return jsonResponse({ received: true, ignored: true });
    }
    if (!/^\d{5,20}$/.test(dataId)) {
      return jsonResponse({ received: true, ignored: true });
    }

    const verified = await verifyMercadoPagoPayment({ paymentId: dataId });
    return jsonResponse({
      received: true,
      verified: verified.ok && verified.verified
    });
  }

  return jsonResponse({ error: 'Ruta de pago no encontrada.' }, 404);
};

export const config = {
  path: '/api/payments/mercadopago/*'
};
