import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { locale } from '@/lib/locale';
import { inquirySources, inquiryStatuses, saludokApi, type Inquiry, type InquiryStatus } from '@/services/saludok';

export default function SaludOKInquiry() {
    const { id } = useParams();
    return <InquiryDetails key={id} id={id ?? ''} />;
}

function InquiryDetails({ id }: { id: string }) {
    const [item, setItem] = useState<Inquiry>();
    const [error, setError] = useState('');
    const [status, setStatus] = useState<InquiryStatus>('new');
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);
    const [version, setVersion] = useState(0);
    const path = `/seller/inquiries/${encodeURIComponent(id)}`;

    useEffect(() => {
        const controller = new AbortController();
        saludokApi<Inquiry>(path, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) {
                setItem(data);
                setStatus(data.status);
            }
        }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
        return () => controller.abort();
    }, [path, version]);

    async function changeStatus(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setSaved(false);
        try {
            await saludokApi(path, { method: 'PATCH', body: JSON.stringify({ status }) });
            setVersion(current => current + 1);
            setSaved(true);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos actualizar el estado.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="card mx-4 my-6 max-w-2xl space-y-4 p-6 sm:mx-auto">
            <Link to="/referrals" className="text-primary-700 dark:text-primary-300">Volver a Mis referidos</Link>
            <h1 className="text-2xl font-bold">{item?.name ?? 'Consulta de SaludOK'}</h1>
            {error && <p role="alert" className="text-error">{error}</p>}
            {!item && !error && <p role="status">Cargando…</p>}
            {item && <>
                <p>Teléfono <a href={`tel:+${item.phone}`} className="text-primary-700 dark:text-primary-300">+{item.phone}</a></p>
                <p>Fecha {new Date(item.created_at).toLocaleString(locale)}</p>
                <p>Origen {inquirySources[item.source]}</p>
                {item.duplicate_pending ? <p role="status">Para validar · Pendiente de revisión administrativa</p> :
                    <form className="space-y-3" onSubmit={changeStatus}>
                        <label className="block">
                            Estado
                            <select className="input mt-1 w-full" value={status} disabled={saving}
                                onChange={event => setStatus(event.target.value as InquiryStatus)}>
                                {Object.entries(inquiryStatuses).map(([value, label]) =>
                                    <option key={value} value={value}>{label}</option>)}
                            </select>
                        </label>
                        <button type="submit" className="btn-primary" disabled={saving || status === item.status}>
                            Guardar estado
                        </button>
                    </form>}
                {saved && <p role="status">Estado actualizado.</p>}
            </>}
        </section>
    );
}
