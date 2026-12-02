import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { refreshOnce } from '@/shared/api';

import { useSessionStore } from './session-store';

/** 만료 60초 전에 갱신한다 — 첫 요청이 401을 맞고 되돌아오는 왕복을 줄인다 */
export const REFRESH_LEAD_MS = 60_000;

/**
 * 루트 레이아웃 전용. 앱은 포그라운드에서만 타이머를 두고, 복귀 시 이미 지났으면 바로 갱신한다.
 * 웹은 탭이 숨어도 타이머를 둔다 — 브라우저는 숨은 탭의 타이머를 늦출 뿐 멈추지 않고, 구독 소켓도 숨은 채 다시 붙는다
 */
export function useProactiveRefresh(): void {
  const expiresAt = useSessionStore((s) => s.expiresAt);
  const [foreground, setForeground] = useState(
    Platform.OS === 'web' || AppState.currentState !== 'background',
  );
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) =>
      setForeground(state !== 'background'),
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!foreground || expiresAt === null) return;
    const id = setTimeout(
      () => void refreshOnce(),
      Math.max(0, expiresAt - REFRESH_LEAD_MS - Date.now()),
    );
    return () => clearTimeout(id);
  }, [foreground, expiresAt]);
}
