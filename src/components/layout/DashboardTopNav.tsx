'use client';

import { useShellBrand } from '@/components/providers/tenant-brand-scope';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { JoinOrganizationDialog } from '@/components/organizations/JoinOrganizationDialog';
import { useAuth } from '@/hooks/useAuth';
import { isDeveloperOnly } from '@/lib/developer-access';
import { useEntitledServiceTags } from '@/hooks/use-dashboard-api';
import { useLogout } from '@/hooks/useLogout';
import { useAuthStore } from '@/store/auth-store';
import { useVisibleServices, type ServiceKey, AppSwitcherGrid, AppSwitcherTrigger } from '@bengo-hub/shared-ui-lib/app-switcher';
import { AccountPanel, ANY_SERVICE } from '@bengo-hub/shared-ui-lib/account-panel';
import api from '@/lib/api-client';
import { useToast } from '@/hooks/use-toast';
import axios from 'axios';
import {
  Bell,
  Home,
  Menu,
  Search,
  Settings,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

// Same convention as every other *-ui's header.tsx SERVICE_URLS map: each app
// resolves its own env vars as literal expressions so its bundler can
// statically inline them, then hands the resolved base URLs to
// useVisibleServices — see shared-ui-lib's app-switcher README for why this
// isn't resolved inside the shared hook itself.
const SERVICE_URLS: Partial<Record<ServiceKey, string>> = {
  pos: process.env.NEXT_PUBLIC_POS_UI_URL ?? 'https://pos.codevertexafrica.com',
  inventory: process.env.NEXT_PUBLIC_INVENTORY_UI_URL ?? 'https://inventory.codevertexafrica.com',
  treasury: process.env.NEXT_PUBLIC_TREASURY_UI_URL ?? 'https://books.codevertexafrica.com',
  marketflow: process.env.NEXT_PUBLIC_CRM_UI_URL ?? 'https://marketflow.codevertexafrica.com',
  logistics: process.env.NEXT_PUBLIC_LOGISTICS_UI_URL ?? 'https://logistics.codevertexafrica.com',
  erp: process.env.NEXT_PUBLIC_ERP_UI_URL ?? 'https://erp.codevertexafrica.com',
  ordering: process.env.NEXT_PUBLIC_ORDERING_UI_URL ?? 'https://ordering.codevertexafrica.com',
  subscriptions: process.env.NEXT_PUBLIC_SUBSCRIPTIONS_UI_URL ?? 'https://pricing.codevertexafrica.com',
  projects: process.env.NEXT_PUBLIC_PROJECTS_UI_URL ?? 'https://projects.codevertexafrica.com',
  afya: process.env.NEXT_PUBLIC_HOSPITAL_UI_URL ?? 'https://afya.codevertexafrica.com',
  mail: process.env.NEXT_PUBLIC_MAIL_UI_URL ?? 'https://webmail.codevertexafrica.com',
  notifications: process.env.NEXT_PUBLIC_NOTIFICATIONS_UI_URL ?? 'https://notifications.codevertexafrica.com',
  library: process.env.NEXT_PUBLIC_LIBRARY_UI_URL ?? 'https://library.codevertexafrica.com',
  ticketing: process.env.NEXT_PUBLIC_TICKETING_UI_URL ?? 'https://ticketing.codevertexafrica.com',
  ispbilling: process.env.NEXT_PUBLIC_ISPBILLING_UI_URL ?? 'https://ispbilling.codevertexafrica.com',
  truload: process.env.NEXT_PUBLIC_TRULOAD_UI_URL ?? 'https://truload.codevertexafrica.com',
};

/**
 * The dashboard top bar. Navigation lives in the shared DashboardSidebar (a drawer below 1024px,
 * opened by the menu button here), so phone and desktop always show the same items.
 */
export function DashboardTopNav({ onMenuClick, menuControls }: { onMenuClick?: () => void; menuControls?: string }) {
  const user = useAuthStore((state) => state.user);
  const logout = useLogout();
  const brand = useShellBrand();
  const { isPlatformOwner, isTenantAdmin } = useAuth();
  // Developer accounts have no organisation to join and no business apps to switch to.
  const developerOnly = !!user && !isPlatformOwner && isDeveloperOnly(user.roles, user.tenants);
  const [accountPanelOpen, setAccountPanelOpen] = useState(false);
  const setActiveTenant = useAuthStore((state) => state.setActiveTenant);
  const { toast } = useToast();

  // Moves this dashboard's session to another organisation (auth-api checks membership and that
  // organisation's MFA rule), then reloads so every page reads the new session tenant. When the
  // organisation asks for an authenticator code this session never gave, the person signs in again
  // for it, where the code is asked.
  const switchOrganisation = async (slug: string) => {
    try {
      await api.post('/api/v1/auth/me/session/tenant', { slug }, { headers: { 'X-Requested-With': 'codevertex' } });
      const target = user?.tenants?.find((t) => t.slug === slug);
      if (target) setActiveTenant(target);
      window.location.assign('/dashboard');
    } catch (err) {
      const code = axios.isAxiosError(err) ? (err.response?.data as { code?: string } | undefined)?.code : undefined;
      if (code === 'mfa_required') {
        window.location.assign(`/login?tenant=${encodeURIComponent(slug)}&return_to=${encodeURIComponent('/dashboard')}`);
        return;
      }
      toast({ title: 'Could not switch organisation', description: 'Try again, or sign in again choosing that organisation.', variant: 'destructive' });
    }
  };

  const displayTitle = brand.isPlatform ? 'Codevertex Accounts' : `${brand.name} Accounts`;
  const orgSlug = user?.tenant?.slug ?? user?.tenants?.[0]?.slug ?? '';
  // A service outside the plan stays visible as "Not in your plan" with a link to the plans page, so
  // members discover the rest of the suite (the shared switcher default).
  const activeServiceTags = useEntitledServiceTags(user?.tenant?.id ?? user?.tenants?.[0]?.id);
  const rawServices = useVisibleServices({
    orgSlug,
    urls: SERVICE_URLS,
    canManageLinks: isPlatformOwner || isTenantAdmin,
    activeServiceTags,
    upgradeUrl: SERVICE_URLS.subscriptions ? `${SERVICE_URLS.subscriptions}/${orgSlug}` : null,
  });
  // mail-ui doesn't share this app's SSO session (it authenticates its own
  // mailbox credential separately) — its real entry point is /login?tenant=,
  // not the `${base}/${slug}` shape every other service uses.
  const services = rawServices.map((svc) =>
    svc.key === 'mail' && svc.href ? { ...svc, href: `${SERVICE_URLS.mail}/login?tenant=${orgSlug}` } : svc,
  );

  return (
    <>
    <header className="h-14 md:h-20 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-30 px-4 sm:px-8 flex items-center justify-between">
      {/* Left: hamburger (mobile) + title */}
      <div className="flex items-center gap-3">
        {/* Hamburger — only on mobile where sidebar is hidden */}
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden rounded-xl"
          onClick={onMenuClick}
          aria-label="Open menu"
          aria-controls={menuControls}
        >
          <Menu className="h-5 w-5 text-slate-600 dark:text-slate-400" />
        </Button>
        <Link href="/dashboard" className="hidden lg:flex p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">
          <Home className="h-5 w-5 text-primary" />
        </Link>
        <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white uppercase truncate max-w-[130px] sm:max-w-none">
          {displayTitle}
        </h1>
      </div>

      {/* Center: Search (Placeholder) - Hidden on mobile */}
      <div className="hidden lg:flex relative w-80 xl:w-96 max-w-full">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          type="search"
          placeholder="Search..."
          className="pl-10 h-10 bg-slate-50 dark:bg-slate-800 border-none rounded-xl focus-visible:ring-1 focus-visible:ring-primary/30"
        />
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1 sm:gap-3">
        {!developerOnly && (
          <div className="hidden sm:block">
            <JoinOrganizationDialog />
          </div>
        )}
        <ThemeToggle />

        {!developerOnly && (
          <AppSwitcherTrigger services={services} className="relative inline-flex size-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors" />
        )}

        <Button variant="ghost" size="icon" className="relative group rounded-xl">
          <Bell className="h-5 w-5 text-slate-600 dark:text-slate-400 group-hover:text-primary transition-colors" />
          <span className="absolute top-2 right-2 w-2 h-2 bg-rose-500 rounded-full border-2 border-white dark:border-slate-900" />
        </Button>

        <button
          onClick={() => setAccountPanelOpen(true)}
          className="flex items-center gap-2 sm:gap-3 pl-1 pr-1 sm:pl-2 sm:pr-3 h-12 rounded-2xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all border border-transparent group"
        >
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-primary to-rose-400 flex items-center justify-center text-white font-bold text-xs shadow-lg shadow-primary/20 transition-transform group-hover:scale-105">
            {user?.name?.charAt(0) || user?.email?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="hidden md:block text-left">
            <p className="text-xs font-black text-slate-900 dark:text-white truncate max-w-[100px]">
              {user?.name || user?.email?.split('@')[0]}
            </p>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              {user?.roles?.[0] || 'User'}
            </p>
          </div>
        </button>
      </div>
    </header>

    <AccountPanel
      open={accountPanelOpen}
      onClose={() => setAccountPanelOpen(false)}
      user={{ name: user?.name || user?.email?.split('@')[0] || 'Account', email: user?.email || '' }}
      onSignOut={() => logout()}
      orgSwitcher={{
        authApiBase: api.defaults.baseURL ?? 'https://sso.codevertexafrica.com',
        withCredentials: true,
        service: ANY_SERVICE,
        currentSlug: user?.tenant?.slug ?? '',
        userKey: user?.id,
        onSwitch: (slug) => void switchOrganisation(slug),
      }}
    >
      <div className="flex flex-col gap-3">
        <div className="w-fit rounded-lg bg-primary/5 border border-primary/10 px-2 py-1">
          <p className="text-[10px] font-black text-primary uppercase tracking-widest">{user?.roles?.[0] || 'Member'}</p>
        </div>
        <div className="flex flex-col gap-0.5">
          <Link
            href="/dashboard/profile"
            onClick={() => setAccountPanelOpen(false)}
            className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <User className="h-4 w-4 text-blue-500" /> Account Profile
          </Link>
          <Link
            href="/dashboard/settings"
            onClick={() => setAccountPanelOpen(false)}
            className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <Settings className="h-4 w-4 text-amber-500" /> Preferences
          </Link>
        </div>
        <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
          <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Codevertex Suite</p>
          <AppSwitcherGrid services={services} onNavigate={() => setAccountPanelOpen(false)} label="" />
        </div>
      </div>
    </AccountPanel>
    </>
  );
}
