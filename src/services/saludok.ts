import { APP_CONFIG } from '@/config/app';
import { supabase } from '@/services/supabase';

export const inquiryStatuses = {
    new: 'Nueva',
    contacted: 'Contactada',
    quoted: 'Cotizada',
    needs_validation: 'Para validar',
    not_closed: 'No concretada',
} as const;

export const inquirySources = { public_link: 'Enlace comercial', whatsapp: 'WhatsApp · carga manual' } as const;

export type InquiryStatus = keyof typeof inquiryStatuses;
export type Inquiry = {
    id: string;
    name: string;
    phone: string;
    created_at: string;
    source: keyof typeof inquirySources;
    status: InquiryStatus;
    status_updated_at: string;
    duplicate_pending: boolean;
    seller?: { profile: { display_name: string; username: string } | null } | null;
};

export type InquiryPage = { items: Inquiry[]; more: boolean };
export type SellerSettings = { name: string; username: string; enabled: boolean; whatsapp: string | null };

export async function saludokApi<T>(path: string, options: RequestInit = {}, isPublic = false): Promise<T> {
    const headers = new Headers(options.headers);
    if (options.body) headers.set('Content-Type', 'application/json');
    if (!isPublic) {
        const { data } = await supabase.auth.getSession();
        if (!data.session) throw new Error('Iniciá sesión para continuar.');
        headers.set('Authorization', `Bearer ${data.session.access_token}`);
    }

    let response: Response;
    try {
        response = await fetch(`${APP_CONFIG.apiUrl.replace(/\/$/, '')}/api/saludok${path}`, { ...options, headers });
    } catch (error) {
        if (options.signal?.aborted) throw error;
        throw new Error('No pudimos conectar con SaludOK. Volvé a intentar.');
    }
    if (response.status === 204) return undefined as T;
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload === null) {
        const safeError = [400, 404, 409, 429].includes(response.status) ? payload?.error : undefined;
        throw new Error(typeof safeError === 'string' && !['Not found', 'Malformed request body'].includes(safeError)
            ? safeError
            : response.status === 401 || response.status === 403
                ? 'Tu cuenta no tiene acceso a esta operación de SaludOK.'
                : 'No pudimos completar la operación. Volvé a intentar.');
    }
    return payload;
}
