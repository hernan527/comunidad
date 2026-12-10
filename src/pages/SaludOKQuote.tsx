import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import InquiryForm from '@/components/saludok/InquiryForm';
import { saludokApi } from '@/services/saludok';

export default function SaludOKQuote() {
    const { link } = useParams();
    return <Quote key={link} link={link ?? ''} />;
}

function Quote({ link }: { link: string }) {
    const [seller, setSeller] = useState<{ name: string; whatsapp: string | null }>();
    const [error, setError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        setSeller(undefined);
        setError('');
        saludokApi<{ name: string; whatsapp: string | null }>(`/public/${encodeURIComponent(link)}`,
            { signal: controller.signal }, true)
            .then(setSeller)
            .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
        return () => controller.abort();
    }, [link]);

    return (
        <main className="mx-auto min-h-screen max-w-xl px-4 py-10 sm:py-16">
            <section className="card space-y-5 p-6 sm:p-8">
                <p className="font-semibold text-primary-700 dark:text-primary-300">SaludOK</p>
                <h1 className="text-2xl font-bold">Solicitá una cotización</h1>
                {error ? <p role="alert">{error}</p> : seller ? <>
                    <p>Te atiende <strong>{seller.name}</strong>.</p>
                    {seller.whatsapp && <a href={`https://wa.me/${seller.whatsapp}`} className="btn-secondary"
                        target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>}
                    <InquiryForm
                        buttonText="Enviar consulta"
                        successText="Recibimos tu consulta. Tu vendedor se va a poner en contacto con vos."
                        onSubmit={data => saludokApi<void>(`/public/${encodeURIComponent(link)}`,
                            { method: 'POST', body: JSON.stringify(data) }, true)}
                    />
                </> : <p role="status">Cargando…</p>}
            </section>
        </main>
    );
}
