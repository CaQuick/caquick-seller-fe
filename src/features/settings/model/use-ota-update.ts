import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * 앱 시작 시 OTA 1회 확인. dev client·업데이트 비활성 빌드는 건너뛴다.
 * 웹은 새로고침이 곧 새 번들이고 expo-updates는 늘 '최신'이라 확인하지 않는다
 */
export function useOtaUpdate(): void {
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    void (async () => {
      const { isAvailable } = await Updates.checkForUpdateAsync();
      if (!isAvailable) return;
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    })().catch(() => {
      // 다음 실행에서 다시 시도한다
    });
  }, []);
}
