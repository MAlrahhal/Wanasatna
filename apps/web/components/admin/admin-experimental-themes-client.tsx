'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT, type RoomThemeId } from '@wanasatna/shared';
import { useAuth } from '@/contexts/auth-context';
import { fetchAdminExperimentalGames } from '@/lib/admin/api';
import { buildLobbyUrl } from '@/lib/room/session';
import { emitRoomAck } from '@/lib/room-v2/emit';
import { getRoomSessionManager } from '@/lib/room-v2';
import { ROOM_THEME_CATALOG } from '@/lib/room/room-theme-catalog';

export function AdminExperimentalThemesClient() {
  const router = useRouter();
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingTheme, setPendingTheme] = useState<RoomThemeId | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminExperimentalGames().then((response) => {
      if (cancelled) return;
      setEnabled(response.ok && response.data.enabled);
      setError(response.ok ? null : 'تعذر التحقق من إتاحة المعاينة التجريبية.');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function openPreview(themeId: RoomThemeId) {
    if (!enabled || pendingTheme || user?.role !== 'ADMIN') return;
    setPendingTheme(themeId);
    setError(null);
    const manager = getRoomSessionManager();
    let createdRoom = false;
    try {
      const created = await manager.create(user.preferredDisplayName);
      if (!created.success) {
        setError(created.error.message);
        return;
      }
      createdRoom = true;
      const selected = await emitRoomAck<{ roomId: string; themeId: RoomThemeId }>(
        SELECT_EXPERIMENTAL_THEME_PREVIEW_EVENT,
        { themeId },
      );
      if (!selected.success) {
        setError(selected.error.message);
        await manager.leave();
        return;
      }
      router.push(buildLobbyUrl(created.data.roomCode));
    } catch {
      if (createdRoom) await manager.leave();
      setError('تعذر فتح غرفة المعاينة. حاول مرة أخرى.');
    } finally {
      setPendingTheme(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-wanas-warning text-xs font-bold">للاختبار فقط</p>
        <h1 className="text-wanas-text-primary mt-1 text-2xl font-bold">الثيمات التجريبية</h1>
        <p className="text-wanas-text-muted mt-2 max-w-2xl text-sm">
          اختر مظهرًا لإنشاء غرفة معاينة حقيقية والدخول إلى لوبيها وحدك. لا تحتاج إلى بدء مباراة.
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-wanas-error text-sm">
          {error}
        </p>
      ) : null}
      {loading ? <p className="text-wanas-text-muted text-sm">جاري التحميل…</p> : null}
      {!loading && !enabled ? (
        <p className="text-wanas-text-muted text-sm">المعاينة التجريبية غير متاحة في هذه البيئة.</p>
      ) : null}
      {enabled ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="الثيمات التجريبية">
          {ROOM_THEME_CATALOG.map((theme) => (
            <button
              key={theme.id}
              type="button"
              disabled={pendingTheme !== null}
              onClick={() => void openPreview(theme.id)}
              className="border-wanas-border bg-wanas-surface hover:border-wanas-accent focus-visible:outline-wanas-accent relative flex min-h-28 items-center gap-3 overflow-hidden rounded-2xl border p-4 text-right focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
            >
              {theme.id !== 'default' ? (
                <Image
                  src={`/room-themes/${theme.id}.webp`}
                  alt=""
                  width={88}
                  height={88}
                  unoptimized
                  className="pointer-events-none h-20 w-20 shrink-0 object-contain"
                />
              ) : (
                <span
                  className="h-16 w-16 shrink-0 rounded-xl"
                  style={{
                    background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})`,
                  }}
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0">
                <span className="text-wanas-text-primary block font-bold">{theme.name}</span>
                <span className="text-wanas-text-muted mt-1 block text-xs">
                  {pendingTheme === theme.id ? 'جاري إنشاء الغرفة…' : 'ادخل لوبي المعاينة'}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
