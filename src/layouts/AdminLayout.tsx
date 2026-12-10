import { copy, t } from '@/lib/locale';
import { NavLink, Outlet, Navigate } from 'react-router-dom';
import {
    LayoutDashboard,
    Users,
    UserPlus,
    FileText,
    Tag,
    Megaphone,
    ChevronLeft,
    Shield,
    CreditCard,
    Rocket,
    Database,
    Key,
    Radio,
    Settings,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';

type NavItem = {
    path: string;
    label: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
    moderatorAccess?: boolean; // true = moderators can see this item
};

const navItems: NavItem[] = [
    { path: '/admin', label: t("Dashboard"), icon: LayoutDashboard, end: true },
    { path: '/admin/users', label: t("Users"), icon: Users },
    { path: '/admin/referrals', label: copy.adminReferrals, icon: UserPlus },
    { path: '/admin/content', label: t("Content"), icon: FileText, moderatorAccess: true },
    { path: '/admin/categories', label: t("Categories"), icon: Tag },
    { path: '/admin/announcements', label: t("Announcements"), icon: Megaphone },
    { path: '/admin/subscriptions', label: t("Subscriptions"), icon: CreditCard },
    { path: '/admin/activations', label: t("Activations"), icon: Key, moderatorAccess: true },
    { path: '/admin/showcases', label: t("Showcases"), icon: Rocket, moderatorAccess: true },
    { path: '/admin/live-room', label: t("Live Room"), icon: Radio },
    { path: '/admin/backups', label: t("Backups"), icon: Database },
    { path: '/admin/site-settings', label: t("Site Settings"), icon: Settings },
];

export default function AdminLayout() {
    const [collapsed, setCollapsed] = useState<boolean | null>(null);
    const expanded = collapsed === false;
    const collapsedOnMobile = collapsed !== false;
    const labelVisibility = collapsedOnMobile ? 'hidden md:inline' : '';
    const { isPlatformAdmin, profile } = useAuth();
    const isModerator = profile?.role === 'moderator';

    // Filter nav items based on role
    const visibleNavItems = isModerator
        ? navItems.filter((item) => item.moderatorAccess)
        : navItems;

    // Moderators landing on /admin should redirect to their first allowed page
    if (isModerator && window.location.pathname === '/admin') {
        return <Navigate to="/admin/content" replace />;
    }

    return (
        <div className="h-screen bg-gray-50 dark:bg-surface-950 flex overflow-hidden">
            {/* Sidebar - Fixed height with sticky positioning */}
            <aside
                className={`bg-gray-900 dark:bg-surface-900 text-white transition-all duration-300 ${collapsed === true ? 'w-16' : expanded ? 'w-52 md:w-64' : 'w-16 md:w-64'
                    } flex flex-col h-screen sticky top-0 flex-shrink-0`}
            >
                {/* Header */}
                <div className="h-16 flex items-center justify-between px-4 border-b border-gray-700 dark:border-surface-700 flex-shrink-0">
                    {collapsed !== true && (
                        <div className={`${collapsedOnMobile ? 'hidden md:flex' : 'flex'} items-center gap-2`}>
                            <Shield className="w-6 h-6 text-primary-400" />
                            <span className="font-semibold">{isPlatformAdmin ? t("Admin Panel") : t("Mod Panel")}</span>
                        </div>
                    )}
                    <button
                        onClick={() => setCollapsed(!(collapsed ?? window.matchMedia('(max-width: 767px)').matches))}
                        aria-label={copy.toggleAdminNavigation}
                        className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
                        title={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
                    >
                        <ChevronLeft
                            className={`w-5 h-5 transition-transform ${collapsed ? 'rotate-180' : ''}`}
                        />
                    </button>
                </div>

                {/* Navigation - Scrollable if needed */}
                <nav className="flex-1 py-4 overflow-y-auto">
                    <ul className="space-y-1 px-2">
                        {visibleNavItems.map(({ path, label, icon: Icon, end }) => (
                            <li key={path}>
                                <NavLink
                                    to={path}
                                    end={end}
                                    className={({ isActive }) =>
                                        `flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${isActive
                                            ? 'bg-primary-500 text-white'
                                            : 'text-gray-300 hover:bg-gray-700 hover:text-white'
                                        }`
                                    }
                                    title={label}
                                    aria-label={label}
                                >
                                    <Icon className="w-5 h-5 flex-shrink-0" />
                                    {collapsed !== true && <span className={labelVisibility}>{label}</span>}
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </nav>

                {/* Back to site - Always visible at bottom */}
                <div className="p-2 border-t border-gray-700 dark:border-surface-700 flex-shrink-0">
                    <NavLink
                        to="/"
                        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
                        title={t("Back to Site")}
                    >
                        <ChevronLeft className="w-5 h-5" />
                        {collapsed !== true && <span className={labelVisibility}>{t("Back to Site")}</span>}
                    </NavLink>
                </div>
            </aside>

            {/* Main content - Scrollable independently */}
            <main className="flex-1 overflow-y-auto">
                <div className="max-w-5xl mx-auto p-4 sm:p-6">
                    <Outlet />
                </div>
            </main>
        </div>
    );
}
