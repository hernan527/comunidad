import { supabaseAdmin } from '../lib/supabase.js';

type Delivery = {
    lead_id: string;
    lease_id: string;
    payload: Record<string, unknown>;
};

function configuration() {
    const address = process.env.SALUDOK_WEBHOOK_URL?.trim();
    const token = process.env.SALUDOK_WEBHOOK_TOKEN?.trim();
    if (!address && !token) return null;
    const url = URL.canParse(address ?? '') ? new URL(address!) : null;
    const local = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!url || !token || /[^\x21-\x7e]/.test(token) || url.username || url.password ||
        (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
        console.error('[SaludOK] Configuración de webhook inválida. Los envíos quedan en cola.');
        return null;
    }
    return { url, token };
}

export function startSaludokWebhookWorker() {
    const config = configuration();
    if (!config) return () => Promise.resolve();
    const { url, token } = config;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let active: Promise<void>;

    async function deliver(delivery: Delivery) {
        let delivered = false;
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                    'Idempotency-Key': delivery.lead_id,
                },
                body: JSON.stringify(delivery.payload),
                redirect: 'error',
                signal: AbortSignal.timeout(5000),
            });
            delivered = response.ok;
            if (!delivered) console.warn('[SaludOK] Webhook respondió con HTTP', response.status);
            await response.body?.cancel().catch(() => undefined);
        } catch {
            console.warn('[SaludOK] No se pudo conectar con el webhook.');
        }

        const { error } = await supabaseAdmin.rpc('saludok_finish_webhook', {
            p_lead_id: delivery.lead_id, p_lease_id: delivery.lease_id, p_delivered: delivered,
        });
        if (error) console.error('[SaludOK] No se pudo registrar el resultado del envío:', error.code);
    }

    function poll() {
        active = (async () => {
            const { data, error } = await supabaseAdmin.rpc('saludok_claim_webhooks');
            if (error) {
                console.error('[SaludOK] No se pudo consultar la cola:', error.code);
                return;
            }
            await Promise.allSettled((data as Delivery[]).map(deliver));
        })().catch(() => console.error('[SaludOK] Falló el procesamiento de la cola.'))
            .finally(() => {
                if (!stopped) timer = setTimeout(poll, 5000);
            });
    }

    poll();
    return () => {
        stopped = true;
        clearTimeout(timer);
        return active;
    };
}
