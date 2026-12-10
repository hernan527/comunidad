import { useState, type FormEvent } from 'react';
import { saludokApi, type SellerSettings } from '@/services/saludok';

export default function SellerAdministration() {
    const [username, setUsername] = useState('');
    const [seller, setSeller] = useState<SellerSettings>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);

    async function findSeller(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setSeller(undefined);
        setError('');
        setSaved(false);
        try {
            setSeller(await saludokApi<SellerSettings>(`/admin/sellers/${encodeURIComponent(username.trim())}`));
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos buscar la cuenta.');
        } finally {
            setBusy(false);
        }
    }

    async function saveSeller(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!seller) return;
        setBusy(true);
        setError('');
        setSaved(false);
        try {
            await saludokApi('/admin/sellers', {
                method: 'PUT',
                body: JSON.stringify({
                    username: seller.username, enabled: seller.enabled, whatsapp: seller.whatsapp?.trim() || null,
                }),
            });
            setSaved(true);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos guardar la configuración.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="card space-y-4 p-5">
            <h2 className="text-lg font-semibold">Habilitar vendedores</h2>
            <form onSubmit={findSeller} className="flex flex-wrap items-end gap-3">
                <label className="grow">
                    Nombre de usuario en Roost
                    <input className="input mt-1 w-full" value={username} required disabled={busy}
                        onChange={event => setUsername(event.target.value)} />
                </label>
                <button type="submit" className="btn-secondary" disabled={busy}>Buscar cuenta</button>
            </form>
            {seller && <form onSubmit={saveSeller} className="space-y-3 border-t border-surface-200 pt-4 dark:border-surface-700">
                <p><strong>{seller.name}</strong> (@{seller.username})</p>
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={seller.enabled} disabled={busy}
                        onChange={event => { setSaved(false); setSeller({ ...seller, enabled: event.target.checked }); }} />
                    Habilitado para recibir consultas
                </label>
                <label className="block">
                    WhatsApp con código de país (opcional)
                    <input className="input mt-1 w-full" type="tel" placeholder="+54 9 11 1234 5678"
                        value={seller.whatsapp ?? ''} disabled={busy} maxLength={40}
                        onChange={event => { setSaved(false); setSeller({ ...seller, whatsapp: event.target.value }); }} />
                </label>
                <button type="submit" className="btn-primary" disabled={busy}>Guardar vendedor</button>
            </form>}
            {error && <p role="alert" className="text-error">{error}</p>}
            {saved && <p role="status">Guardaste la configuración del vendedor.</p>}
        </section>
    );
}
