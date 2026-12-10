import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { supabaseAdmin } from '../lib/supabase.js';

export const saludokRouter = Router();
const publicRouter = Router();
const sellerRouter = Router();
const adminRouter = Router();

const invalid = 'Revisá los datos ingresados.';
const writeError = 'No pudimos guardar los cambios. Volvé a intentar.';
const readError = 'No pudimos cargar los datos. Volvé a intentar.';
const unavailable = 'El enlace de SaludOK no está disponible.';
const missing = 'No encontramos la consulta.';
const uuid = z.uuid();
const phone = z.string().trim().max(40)
    .regex(/^\+?[\d ()-]+$/)
    .transform(value => value.replace(/\D/g, '').replace(/^00/, ''))
    .pipe(z.string().regex(/^[1-9][0-9]{7,14}$/));
const intake = z.strictObject({
    name: z.string().trim().min(2).max(120),
    phone,
});
const statusUpdate = z.strictObject({
    status: z.enum(['new', 'contacted', 'quoted', 'needs_validation', 'not_closed']),
});
const commercialStatusUpdate = statusUpdate.extend({
    lead_id: uuid,
    changed_at: z.iso.datetime({ offset: true }),
});
const sellerSettings = z.strictObject({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,30}$/),
    enabled: z.boolean(),
    whatsapp: phone.nullable(),
});
const review = z.strictObject({ accept: z.boolean() });
const pageQuery = z.coerce.number().int().min(0).max(10000).default(0);
const pageSize = 25;
const inquiryFields = 'id,name,phone,created_at,source,status,status_updated_at,duplicate_pending';

export async function receiveSaludokStatus(req: Request, res: Response) {
    res.set('Cache-Control', 'no-store');
    const token = process.env.SALUDOK_STATUS_WEBHOOK_TOKEN?.trim();
    if (!token) return res.status(503).json({ error: 'El webhook de estados de SaludOK no está configurado.' });

    const hash = (value: string) => createHash('sha256').update(value).digest();
    if (!timingSafeEqual(hash(req.get('Authorization') ?? ''), hash(`Bearer ${token}`))) {
        return res.status(401).json({ error: 'Credencial de webhook inválida.' });
    }

    const parsed = commercialStatusUpdate.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Enviá un lead_id válido, un status de SaludOK y un changed_at ISO 8601 con zona horaria.' });
    }
    const { lead_id, status, changed_at } = parsed.data;
    const { data, error } = await supabaseAdmin.rpc('saludok_sync_inquiry_status', {
        p_id: lead_id, p_status: status, p_changed_at: changed_at,
    });
    if (error) {
        console.error('SaludOK status sync failed:', error.code);
        return res.status(500).json({ error: writeError });
    }
    if (data === 'missing') return res.status(404).json({ error: 'No encontramos una consulta para ese lead_id.' });
    if (data === 'pending') return res.status(409).json({ error: 'La consulta está pendiente de revisión administrativa.' });
    return res.json({ result: data });
}

async function createInquiry(req: Request, res: Response, link: string | null, seller: string | null) {
    const parsed = intake.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: invalid });

    const { data, error } = await supabaseAdmin.rpc('saludok_create_inquiry', {
        p_seller: seller,
        p_link: link,
        p_name: parsed.data.name,
        p_phone: parsed.data.phone,
    });
    if (error) {
        console.error('SaludOK intake failed:', error.code);
        return res.status(500).json({ error: writeError });
    }
    if (!data) return res.status(link ? 404 : 403).json({
        error: link ? unavailable : 'Tu cuenta todavía no está habilitada para recibir consultas.',
    });
    return res.status(201).json({ received: true });
}

publicRouter.get('/:link', async (req, res) => {
    const link = uuid.safeParse(req.params.link);
    if (!link.success) return res.status(404).json({ error: unavailable });
    const { data, error } = await supabaseAdmin.from('saludok_sellers')
        .select('whatsapp, profile:profiles!inner(display_name,is_banned,ban_expires_at)')
        .eq('link_id', link.data)
        .eq('enabled', true)
        .maybeSingle();
    if (error) return res.status(500).json({ error: readError });

    const profile = data?.profile as unknown as {
        display_name: string;
        is_banned: boolean | null;
        ban_expires_at: string | null;
    } | undefined;
    if (!data || !profile || (profile.is_banned &&
        (!profile.ban_expires_at || Date.parse(profile.ban_expires_at) > Date.now()))) {
        return res.status(404).json({ error: unavailable });
    }
    return res.json({ name: profile.display_name, whatsapp: data.whatsapp });
});

publicRouter.post('/:link', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Recibimos demasiados intentos. Volvé a intentar en unos minutos.' },
}), async (req, res) => {
    const link = uuid.safeParse(req.params.link);
    if (!link.success) return res.status(404).json({ error: unavailable });
    return createInquiry(req, res, link.data, null);
});

sellerRouter.get('/', async (_req, res) => {
    const { data, error } = await supabaseAdmin.from('saludok_sellers')
        .select('enabled,link_id')
        .eq('user_id', res.locals.authUser.id)
        .maybeSingle();
    if (error) return res.status(500).json({ error: readError });
    return res.json({ enabled: data?.enabled ?? false, link_id: data?.enabled ? data.link_id : null });
});

sellerRouter.get('/inquiries', async (req, res) => {
    const page = pageQuery.safeParse(req.query.page);
    if (!page.success) return res.status(400).json({ error: invalid });
    const start = page.data * pageSize;
    const { data, error } = await supabaseAdmin.from('saludok_inquiries')
        .select(inquiryFields)
        .eq('seller_id', res.locals.authUser.id)
        .order('created_at', { ascending: false }).order('id')
        .range(start, start + pageSize);
    if (error) return res.status(500).json({ error: readError });
    return res.json({ items: data.slice(0, pageSize), more: data.length > pageSize });
});

sellerRouter.post('/inquiries', (req, res) => createInquiry(req, res, null, res.locals.authUser.id));

sellerRouter.get('/inquiries/:id', async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) return res.status(404).json({ error: missing });
    const { data, error } = await supabaseAdmin.from('saludok_inquiries')
        .select(inquiryFields).eq('id', id.data).eq('seller_id', res.locals.authUser.id).maybeSingle();
    if (error) return res.status(500).json({ error: readError });
    if (!data) return res.status(404).json({ error: missing });
    return res.json(data);
});

sellerRouter.patch('/inquiries/:id', async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    const parsed = statusUpdate.safeParse(req.body);
    if (!id.success) return res.status(404).json({ error: missing });
    if (!parsed.success) return res.status(400).json({ error: invalid });
    const { data, error } = await supabaseAdmin.rpc('saludok_update_inquiry_status', {
        p_id: id.data,
        p_seller: res.locals.authUser.id,
        p_status: parsed.data.status,
    });
    if (error) return res.status(500).json({ error: writeError });
    if (data === 'missing') return res.status(404).json({ error: missing });
    if (data === 'pending') return res.status(409).json({ error: 'La consulta está pendiente de revisión administrativa.' });
    return res.sendStatus(204);
});

adminRouter.get('/inquiries', async (req, res) => {
    const page = pageQuery.safeParse(req.query.page);
    const related = uuid.optional().safeParse(req.query.related);
    if (!page.success || !related.success) return res.status(400).json({ error: invalid });
    const start = page.data * pageSize;
    const query = supabaseAdmin.from('saludok_inquiries').select(
        inquiryFields + ', seller:saludok_sellers(profile:profiles(display_name,username))',
    ).order('duplicate_pending', { ascending: false })
        .order('created_at', { ascending: false }).order('id')
        .range(start, start + pageSize);
    if (related.data) {
        const { data: inquiry, error } = await supabaseAdmin.from('saludok_inquiries')
            .select('phone').eq('id', related.data).maybeSingle();
        if (error) return res.status(500).json({ error: readError });
        if (!inquiry) return res.status(404).json({ error: missing });
        query.eq('phone', inquiry.phone);
    }
    const { data, error } = await query;
    if (error) return res.status(500).json({ error: readError });
    return res.json({ items: data.slice(0, pageSize), more: data.length > pageSize });
});

adminRouter.patch('/inquiries/:id/duplicate', async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    const parsed = review.safeParse(req.body);
    if (!id.success) return res.status(404).json({ error: missing });
    if (!parsed.success) return res.status(400).json({ error: invalid });
    const { data, error } = await supabaseAdmin.rpc('saludok_resolve_duplicate', {
        p_id: id.data,
        p_accept: parsed.data.accept,
    });
    if (error) return res.status(500).json({ error: writeError });
    if (!data) return res.status(409).json({ error: 'La consulta ya no está pendiente de revisión.' });
    return res.sendStatus(204);
});

adminRouter.get('/sellers/:username', async (req, res) => {
    const username = sellerSettings.shape.username.safeParse(req.params.username);
    if (!username.success) return res.status(400).json({ error: invalid });
    const { data, error } = await supabaseAdmin.from('profiles')
        .select('display_name,username,saludok_sellers(enabled,whatsapp)')
        .eq('username', username.data)
        .maybeSingle();
    if (error) return res.status(500).json({ error: readError });
    if (!data) return res.status(404).json({ error: 'No encontramos ese usuario.' });
    const settings = data.saludok_sellers as unknown as { enabled: boolean; whatsapp: string | null } | null;
    return res.json({
        name: data.display_name,
        username: data.username,
        enabled: settings?.enabled ?? false,
        whatsapp: settings?.whatsapp ?? null,
    });
});

adminRouter.put('/sellers', async (req, res) => {
    const parsed = sellerSettings.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: invalid });
    const { username, enabled, whatsapp } = parsed.data;
    const { data, error } = await supabaseAdmin.from('profiles').select('id').eq('username', username).maybeSingle();
    if (error) return res.status(500).json({ error: readError });
    if (!data) return res.status(404).json({ error: 'No encontramos ese usuario.' });

    const { error: writeFailure } = await supabaseAdmin.from('saludok_sellers')
        .upsert({ user_id: data.id, enabled, whatsapp }, { onConflict: 'user_id', defaultToNull: false });
    if (writeFailure) return res.status(500).json({ error: writeError });
    return res.sendStatus(204);
});

saludokRouter.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
saludokRouter.use('/public', publicRouter);
saludokRouter.use((_req, res, next) => {
    if (!res.locals.authUser?.email_confirmed_at) {
        return res.status(401).json({ error: 'Iniciá sesión con una cuenta confirmada para continuar.' });
    }
    return next();
});
saludokRouter.use('/seller', sellerRouter);
saludokRouter.use('/admin', async (_req, res, next) => {
    const { data, error } = await supabaseAdmin.from('profiles').select('role').eq('id', res.locals.authUser.id).single();
    if (error || !data || !['admin', 'superadmin'].includes(data.role)) {
        return res.status(403).json({ error: 'Necesitás permisos de administración.' });
    }
    return next();
}, adminRouter);
