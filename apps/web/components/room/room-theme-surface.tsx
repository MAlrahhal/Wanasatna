'use client';

import { useLayoutEffect, type ReactNode } from 'react';
import { DEFAULT_ROOM_THEME_ID, sanitizeRoomThemeId } from '@wanasatna/shared';
import { useRoom } from '@/contexts/room-context';

export function RoomThemeSurface({ children }: { children: ReactNode }) {
  const { room } = useRoom();
  const themeId = sanitizeRoomThemeId(room?.themeId ?? DEFAULT_ROOM_THEME_ID);
  const hasDocumentArt =
    themeId === 'cat-cafe' || themeId === 'enchanted-forest' || themeId === 'dream-cloud';

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (themeId === DEFAULT_ROOM_THEME_ID) delete root.dataset.roomTheme;
    else root.dataset.roomTheme = themeId;
    return () => {
      if (root.dataset.roomTheme === themeId) delete root.dataset.roomTheme;
    };
  }, [themeId]);

  return (
    <div className="room-theme-surface flex min-h-full flex-1 flex-col" data-room-theme={themeId}>
      {children}
      {themeId !== DEFAULT_ROOM_THEME_ID && !hasDocumentArt ? (
        <span className="room-theme-art" aria-hidden="true" />
      ) : null}
    </div>
  );
}
