import { t } from '@/lib/locale';
import { BookOpen, FileText, Video } from 'lucide-react';
import type { TabValue } from './GroupTabs';

export interface Tab {
    value: TabValue;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}

export const groupTabs: Tab[] = [
    { value: 'feed', label: t("Feed"), icon: BookOpen },
    { value: 'assets', label: t("Assets"), icon: FileText },
    { value: 'recordings', label: t("Recordings"), icon: Video },
];
