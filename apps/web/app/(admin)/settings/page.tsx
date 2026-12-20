'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';

import { PlatformFeeSettings, type PlatformFeeApi } from '@/components/admin/PlatformFeeSettings';
import { Button } from '@/components/ui/button';
import { clearAdminSessionToken, getAdminSessionToken } from '@/lib/admin-session';
import { apiClient } from '@/lib/api-client';
import { dataEventBus, DataEvents } from '@/lib/event-bus';

export default function AdminSettingsPage() {
  const router = useRouter();
  const sessionToken = useMemo(() => getAdminSessionToken(), []);

  useEffect(() => {
    if (!sessionToken) router.replace('/login');
  }, [router, sessionToken]);

  const api = useMemo<PlatformFeeApi | null>(
    () =>
      sessionToken
        ? {
            getConfig: () => apiClient.adminGetPlatformConfig(sessionToken),
            updateFee: (bps) => apiClient.adminUpdatePlatformFee(sessionToken, bps),
            findOwnerFee: (email) => apiClient.adminFindOwnerFee(sessionToken, email),
            setOwnerFee: (id, bps) => apiClient.adminSetOwnerFee(sessionToken, id, bps),
          }
        : null,
    [sessionToken],
  );

  function logout() {
    clearAdminSessionToken();
    dataEventBus.emit(DataEvents.USER_UPDATED, { kind: 'admin', adminAccount: null });
    router.push('/login');
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 py-3 sm:py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold truncate">Settings</h1>
              <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">Platform fee (super admin)</p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/console">
                <Button variant="ghost" size="sm">Console</Button>
              </Link>
              <Link href="/revenue">
                <Button variant="ghost" size="sm">Revenue</Button>
              </Link>
              <Link href="/announcements">
                <Button variant="ghost" size="sm" data-testid="link-admin-announcements">Announcements</Button>
              </Link>
              <Button variant="outline" onClick={logout} aria-label="Sign out" className="shrink-0" data-testid="btn-admin-signout">
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </header>
      <main className="container mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-8">
        {api && <PlatformFeeSettings api={api} />}
      </main>
    </div>
  );
}
