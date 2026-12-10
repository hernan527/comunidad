import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import InquiryForm from '@/components/saludok/InquiryForm';
import SellerAdministration from '@/components/saludok/SellerAdministration';
import { copy, locale } from '@/lib/locale';
import { inquirySources, inquiryStatuses, saludokApi, type InquiryPage } from '@/services/saludok';

type SellerLink = { enabled: boolean; link_id: string | null };

export default function SaludOK({ admin = false }: { admin?: boolean }) {
    const [seller, setSeller] = useState<SellerLink>();
    const [sellerError, setSellerError] = useState('');
    const [inquiries, setInquiries] = useState<InquiryPage>();
    const [listError, setListError] = useState('');
    const [actionError, setActionError] = useState('');
    const [actionMessage, setActionMessage] = useState('');
    const [reviewing, setReviewing] = useState(false);
    const [page, setPage] = useState(0);
    const [version, setVersion] = useState(0);
    const [related, setRelated] = useState<{ id: string; phone: string }>();
    const [copyMessage, setCopyMessage] = useState('');
    const link = seller?.link_id ? new URL(`/saludok/cotizar/${seller.link_id}`, window.location.origin).href : null;

    useEffect(() => {
        if (admin) return;
        const controller = new AbortController();
        saludokApi<SellerLink>('/seller', { signal: controller.signal })
            .then(setSeller)
            .catch(failure => { if (!controller.signal.aborted) setSellerError(failure.message); });
        return () => controller.abort();
    }, [admin]);

    useEffect(() => {
        const controller = new AbortController();
        const query = new URLSearchParams({ page: String(page) });
        if (admin && related) query.set('related', related.id);
        setInquiries(undefined);
        setListError('');
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const data = await saludokApi<InquiryPage>(
                    `/${admin ? 'admin' : 'seller'}/inquiries?${query}`, { signal: controller.signal },
                );
                if (!controller.signal.aborted) {
                    setInquiries(data);
                    setListError('');
                }
            } catch (failure) {
                if (!controller.signal.aborted) setListError(failure instanceof Error ? failure.message : 'No pudimos cargar las consultas.');
            } finally {
                if (!controller.signal.aborted) timer = setTimeout(refresh, 10_000);
            }
        }
        void refresh();
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [admin, page, version, related]);

    async function copyLink() {
        if (!link) return;
        try {
            await navigator.clipboard.writeText(link);
            setCopyMessage('Enlace copiado.');
        } catch {
            setCopyMessage('Seleccioná el enlace y copialo desde el campo.');
        }
    }

    async function addManual(data: { name: string; phone: string }) {
        await saludokApi('/seller/inquiries', { method: 'POST', body: JSON.stringify(data) });
        setPage(0);
        setVersion(current => current + 1);
    }

    async function resolveDuplicate(id: string, accept: boolean) {
        const question = accept
            ? '¿Dar prioridad a esta consulta y cerrar las consultas abiertas de otros vendedores para este teléfono?'
            : '¿Cerrar esta consulta duplicada?';
        if (!window.confirm(question)) return;
        setReviewing(true);
        setActionError('');
        setActionMessage('');
        try {
            await saludokApi(`/admin/inquiries/${id}/duplicate`, {
                method: 'PATCH', body: JSON.stringify({ accept }),
            });
            setVersion(current => current + 1);
            setActionMessage('Resolviste el duplicado.');
        } catch (failure) {
            setActionError(failure instanceof Error ? failure.message : 'No pudimos resolver el duplicado.');
        } finally {
            setReviewing(false);
        }
    }

    return (
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
            <header>
                <p className="mb-2 font-medium text-primary-700 dark:text-primary-300">SaludOK</p>
                <h1 className="text-2xl font-bold">{admin ? copy.adminReferrals : copy.memberReferrals}</h1>
            </header>
            {admin ? <SellerAdministration /> : <>
                {sellerError && <p role="alert" className="text-error">{sellerError}</p>}
                {!seller && !sellerError && <p role="status">Cargando enlace comercial…</p>}
                {seller && !seller.enabled && <p className="card p-5">Tu cuenta todavía no está habilitada para recibir consultas.</p>}
                {link && <>
                    <section className="card space-y-3 p-5">
                        <h2 className="text-lg font-semibold">Enlace comercial</h2>
                        <div className="flex flex-wrap gap-2">
                            <input aria-label="Enlace comercial" className="input min-w-0 flex-1" readOnly
                                value={link} onFocus={event => event.target.select()} />
                            <button type="button" onClick={copyLink} className="btn-secondary">Copiar enlace</button>
                        </div>
                        {copyMessage && <p role="status">{copyMessage}</p>}
                    </section>
                    <section className="card space-y-4 p-5">
                        <h2 className="text-lg font-semibold">Cargar consulta de WhatsApp</h2>
                        <InquiryForm onSubmit={addManual} buttonText="Guardar consulta" successText="Guardaste la consulta." />
                    </section>
                </>}
            </>}
            <section className="card space-y-4 p-5">
                <h2 className="text-lg font-semibold">{admin ? 'Consultas de todos los vendedores' : 'Mis consultas'}</h2>
                {admin && related && <div className="flex flex-wrap items-center gap-2">
                    <p>Mostrando consultas del teléfono +{related.phone}</p>
                    <button type="button" className="btn-secondary" onClick={() => { setRelated(undefined); setPage(0); }}>Ver todas</button>
                </div>}
                {listError && <p role="alert" className="text-error">{listError}</p>}
                {actionError && <p role="alert" className="text-error">{actionError}</p>}
                {actionMessage && <p role="status">{actionMessage}</p>}
                {!inquiries && !listError && <p role="status">Cargando consultas…</p>}
                {inquiries?.items.length === 0 && <p>Todavía no hay consultas para mostrar.</p>}
                {inquiries && inquiries.items.length > 0 && <ul className="divide-y divide-surface-200 dark:divide-surface-700">
                    {inquiries.items.map(item => <li key={item.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 break-words">
                                {admin ? <p className="font-semibold">{item.name}</p> :
                                    <Link to={`/referrals/${item.id}`} className="font-semibold text-primary-700 dark:text-primary-300">{item.name}</Link>}
                                <p className="text-sm">+{item.phone} · {inquirySources[item.source]}</p>
                                <p className="text-sm">{new Date(item.created_at).toLocaleString(locale)}</p>
                                {admin && item.seller?.profile && <p className="text-sm">Vendedor {item.seller.profile.display_name} (@{item.seller.profile.username})</p>}
                            </div>
                            <div className="space-y-1 text-sm">
                                <p className="rounded-md bg-surface-100 px-2 py-1 dark:bg-surface-800">
                                    {inquiryStatuses[item.status]}{item.duplicate_pending && ' · Duplicado pendiente'}
                                </p>
                                <p>Última actualización <time dateTime={item.status_updated_at}>
                                    {new Date(item.status_updated_at).toLocaleString(locale)}
                                </time></p>
                            </div>
                        </div>
                        {admin && item.duplicate_pending && <div className="flex flex-wrap gap-2">
                            {related?.phone !== item.phone && <button type="button" className="btn-secondary"
                                onClick={() => { setRelated({ id: item.id, phone: item.phone }); setPage(0); }}>Ver consultas con este teléfono</button>}
                            <button type="button" disabled={reviewing} className="btn-secondary"
                                onClick={() => resolveDuplicate(item.id, false)}>Cerrar duplicado</button>
                            <button type="button" disabled={reviewing} className="btn-primary"
                                onClick={() => resolveDuplicate(item.id, true)}>Dar prioridad a esta consulta</button>
                        </div>}
                    </li>)}
                </ul>}
                {(page > 0 || inquiries?.more) && <nav aria-label="Páginas de consultas" className="flex gap-2">
                    <button type="button" className="btn-secondary" disabled={page === 0 || !inquiries}
                        onClick={() => setPage(current => current - 1)}>Anterior</button>
                    <button type="button" className="btn-secondary" disabled={!inquiries?.more}
                        onClick={() => setPage(current => current + 1)}>Siguiente</button>
                </nav>}
            </section>
        </div>
    );
}
