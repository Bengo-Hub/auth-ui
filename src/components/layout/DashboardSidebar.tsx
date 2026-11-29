'use client';

import { PLATFORM_LOGO, useShellBrand } from '@/components/providers/tenant-brand-scope';
import { useAuth } from '@/hooks/useAuth';
import { useLogout } from '@/hooks/useLogout';
import { isNavItemActive, useDashboardNav, type NavGroup, type NavItem } from '@/hooks/useDashboardNav';
import { useAuthStore } from '@/store/auth-store';
import { AppSidebar, type AppSidebarGroup, type AppSidebarItem } from '@bengo-hub/shared-ui-lib/navigation';
import { Settings } from 'lucide-react';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Element id of the sidebar, for the top nav's menu button aria-controls. */
export const SIDEBAR_ID = 'app-sidebar';

// Settings is also reachable from the AccountPanel's "Preferences" link; the phone drawer has
// always listed it under Account, so the one shared sidebar keeps it there.
const SETTINGS_ITEM: NavItem = { title: 'Settings', href: '/dashboard/settings', icon: Settings };

function toItem(item: NavItem): AppSidebarItem {
  return { key: item.href, label: item.title, href: item.href, icon: item.icon, external: item.newTab };
}

function toGroup(group: NavGroup): AppSidebarGroup {
  return { key: group.label, label: group.label, items: group.items.map(toItem) };
}

function humanRole(role: string): string {
  return role.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * The dashboard sidebar: the shared AppSidebar (sticky from 1024px with the icon rail, a drawer
 * below that) fed from useDashboardNav, the single source for the role-gated groups.
 */
export function DashboardSidebar({
  mobileOpen,
  onMobileOpenChange,
}: {
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const logout = useLogout();
  const brand = useShellBrand();
  const user = useAuthStore((s) => s.user);
  const { isPlatformOwner } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { accountGroup, orgGroup, developerGroup, securityGroup, platformGroup } = useDashboardNav();

  const groups: AppSidebarGroup[] = [
    { ...toGroup(accountGroup), items: [...accountGroup.items, SETTINGS_ITEM].map(toItem) },
    ...[orgGroup, developerGroup, securityGroup, platformGroup].filter((g): g is NavGroup => g !== null).map(toGroup),
  ];

  const tenantLogo = !brand.isPlatform && brand.logoUrl;
  const role = user?.roles?.[0];

  return (
    <AppSidebar
      id={SIDEBAR_ID}
      brand={{
        name: brand.isPlatform ? 'Codevertex Accounts' : `${brand.name} Accounts`,
        logoUrl: tenantLogo ? brand.logoUrl : PLATFORM_LOGO,
        darkLogoUrl: tenantLogo ? brand.tenant?.logoDarkUrl ?? null : null,
        href: '/dashboard',
        badge: isPlatformOwner ? 'Platform' : undefined,
      }}
      groups={groups}
      pathname={pathname}
      // '/dashboard' and '/dashboard/developer' match their own page only (see isNavItemActive).
      isActive={(item, path) => isNavItemActive(item.href, path ?? null)}
      LinkComponent={Link}
      user={user ? { name: user.name || user.email?.split('@')[0], email: user.email, subtitle: role ? humanRole(role) : null } : null}
      onSignOut={() => logout()}
      theme={{ isDark: resolvedTheme === 'dark', onToggle: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark') }}
      mobileOpen={mobileOpen}
      onMobileOpenChange={onMobileOpenChange}
    />
  );
}
