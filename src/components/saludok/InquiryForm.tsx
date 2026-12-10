import { useState, type FormEvent } from 'react';

type IntakeProps = {
    onSubmit: (data: { name: string; phone: string }) => Promise<void>;
    buttonText: string;
    successText: string;
};

export default function InquiryForm({ onSubmit, buttonText, successText }: IntakeProps) {
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setSaved(false);
        try {
            await onSubmit({ name, phone });
            setName('');
            setPhone('');
            setSaved(true);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos guardar la consulta.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            <label className="block font-medium">
                Nombre y apellido
                <input className="input mt-1 w-full" value={name} onChange={event => setName(event.target.value)}
                    autoComplete="name" required minLength={2} maxLength={120} disabled={saving} />
            </label>
            <label className="block font-medium">
                Teléfono con código de país
                <input className="input mt-1 w-full" type="tel" value={phone} onChange={event => setPhone(event.target.value)}
                    autoComplete="tel" placeholder="+54 9 11 1234 5678" required maxLength={40} disabled={saving} />
            </label>
            {error && <p role="alert" className="text-error">{error}</p>}
            {saved && <p role="status">{successText}</p>}
            <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Guardando…' : buttonText}
            </button>
        </form>
    );
}
