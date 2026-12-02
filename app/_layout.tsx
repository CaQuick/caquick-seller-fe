import '../global.css';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { BootSplash, useProactiveRefresh, useSessionStore } from '@/features/auth';
import { chatsKeys } from '@/features/chats';
import { homeKeys } from '@/features/home';
import { ordersKeys } from '@/features/orders';
import { usePushNotifications } from '@/features/push';
import { useOtaUpdate } from '@/features/settings';
import { bindOnlineManager, disposeWsClient, invalidateOnReconnect } from '@/shared/api';
import { colors } from '@/shared/config/tokens';
import { installWebFonts } from '@/shared/lib/web-fonts';
import { AppToaster, PhoneColumn } from '@/shared/ui';

void SplashScreen.preventAutoHideAsync();
installWebFonts();

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

// 포그라운드 복귀를 TanStack의 focus로, 기기 네트워크를 online으로 — RN에는 window 이벤트가 없다
bindOnlineManager();
AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));

// 구독으로 갱신하는 주문·홈·채팅은 소켓이 끊긴 사이의 변경을 다시 불러와 따라잡는다(웹)
invalidateOnReconnect(queryClient, [ordersKeys.all, homeKeys.all, chatsKeys.all]);

// 세션이 끝나면(로그아웃·강제 해제) 구독 소켓을 끊고 판매자 데이터 캐시를 비운다
useSessionStore.subscribe((s, prev) => {
  if (prev.status !== 'authenticated' || s.status !== 'anonymous') return;
  disposeWsClient();
  queryClient.clear();
});

export default function RootLayout() {
  useProactiveRefresh();
  useOtaUpdate();
  usePushNotifications(queryClient);
  useEffect(() => () => focusManager.setFocused(undefined), []);
  return (
    <GestureHandlerRootView className="flex-1">
      <QueryClientProvider client={queryClient}>
        <PhoneColumn>
          <BottomSheetModalProvider>
            <StatusBar style="dark" />
            <Stack
              screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
            />
            <BootSplash />
            <AppToaster />
          </BottomSheetModalProvider>
        </PhoneColumn>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
