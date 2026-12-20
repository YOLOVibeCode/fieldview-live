'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';

import { AnnouncementSettings, type AnnouncementApi } from '@/components/admin/AnnouncementSettings';
import { Button } from '@/components/ui/button';
import { clearAdminSessionToken, getAdminSessionToken } from '@/lib/admin-session';
import { apiClient } from '@/lib/api-client';
import { dataEventBus, DataEvents } from '@/lib/event-bus';

export default function AdminAnnouncementsPage() {
  const router = useRouter();
  const sessionToken = useMemo(() => getAdminSessionToken(), []);

  useEffect(() => {
    if (!sessionToken) router.replace('/login');
  }, [router, sessionToken]);

  const api = useMemo<AnnouncementApi | null>(
    () =>
      sessionToken
        ? {
            list: () => apiClient.adminListAnnouncements(sessionToken),
            create: (input) => apiClient.adminCreateAnnouncement(sessionToken, input),
            end: (id) => apiClient.adminEndAnnouncement(sessionToken, id),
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
              <h1 className="text-xl sm:text-2xl font-semibold truncate">Announcements</h1>
              <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">
                News for everyone watching (super admin)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/console">
                <Button variant="ghost" size="sm">Console</Button>
              </Link>
              <Link href="/settings">
                <Button variant="ghost" size="sm">Settings</Button>
              </Link>
              <Button variant="outline" onClick={logout} aria-label="Sign out" className="shrink-0" data-testid="btn-admin-signout">
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </header>
      <main className="container mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-8">
        {api && <AnnouncementSettings api={api} />}
      </main>
    </div>
  );
}
