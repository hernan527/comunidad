import { format as formatDate, formatDistanceToNow as formatRelative } from 'date-fns';
import { es } from 'date-fns/locale';
import { messages } from './es-AR';

export const locale = 'es-AR';
export const dateLocale = { ...es, code: locale };

export const copy = {
    memberReferrals: 'Mis referidos',
    adminReferrals: 'Referidos y comisiones',
    adminPanel: 'Panel de administración',
    mobileNavigation: 'Menú de navegación',
    toggleAdminNavigation: 'Alternar menú de administración',
} as const;

export function t(message: keyof typeof messages): string {
    return messages[message];
}

export function format(date: Parameters<typeof formatDate>[0], pattern: string): string {
    return formatDate(date, pattern, { locale: dateLocale });
}

export function formatDistanceToNow(
    date: Parameters<typeof formatRelative>[0],
    options?: Parameters<typeof formatRelative>[1],
): string {
    return formatRelative(date, { ...options, locale: dateLocale });
}

const errorCodes: Record<string, keyof typeof messages> = {
    invalid_credentials: 'Invalid login credentials',
    email_not_confirmed: 'Email not confirmed',
    user_already_exists: 'User already registered',
    email_exists: 'User already registered',
    mfa_verification_failed: 'Invalid TOTP code entered',
    same_password: 'New password should be different from the old password.',
};
const translatedMessages = new Set<string>(Object.values(messages));

export function localizedError(error: unknown, fallback: keyof typeof messages): string {
    if (error && typeof error === 'object') {
        if ('code' in error && typeof error.code === 'string' && Object.prototype.hasOwnProperty.call(errorCodes, error.code)) {
            return t(errorCodes[error.code]);
        }
        if ('message' in error && typeof error.message === 'string') {
            if (Object.prototype.hasOwnProperty.call(messages, error.message)) {
                return t(error.message as keyof typeof messages);
            }
            if (translatedMessages.has(error.message)) return error.message;
        }
    }
    return t(fallback);
}

export function formatDecimal(value: number, digits: number): string {
    return value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatTimeUnit(value: number, unit: 'day' | 'hour' | 'minute'): string {
    return value.toLocaleString(locale, { style: 'unit', unit, unitDisplay: 'long' });
}
