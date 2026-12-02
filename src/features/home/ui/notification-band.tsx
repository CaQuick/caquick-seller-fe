import { Pressable, Text, View } from 'react-native';

import { colors } from '@/shared/config/tokens';
import {
  requestBrowserNotificationPermission,
  useBrowserNotificationPermission,
} from '@/shared/lib/browser-notification';
import { Icon } from '@/shared/ui';

import { HOME_COPY } from '../model/home';

/**
 * 웹 브라우저 알림 권한이 미정일 때만 보이는 홈 상단 띠. 권한 팝업은 사용자가 누를 때만 띄운다.
 * 네이티브는 OS 푸시라 권한이 늘 unsupported로 읽혀 그리지 않는다
 */
export function NotificationBand() {
  const permission = useBrowserNotificationPermission();
  if (permission !== 'default') return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${HOME_COPY.notificationBand}, ${HOME_COPY.notificationBandHint}`}
      onPress={() => void requestBrowserNotificationPermission()}
      className="mx-5 mt-3 flex-row items-center gap-2.5 rounded-lg bg-tint px-4 py-3"
    >
      <Icon name="bell" size={18} color={colors.primaryStrong} />
      <View className="flex-1 gap-0.5">
        <Text className="font-sans text-md font-semibold tracking-tight text-text3">
          {HOME_COPY.notificationBand}
        </Text>
        <Text className="font-sans text-sm tracking-tight text-label">
          {HOME_COPY.notificationBandHint}
        </Text>
      </View>
      <Icon name="chevronRight" size={16} color={colors.chevron} strokeWidth={2.5} />
    </Pressable>
  );
}
