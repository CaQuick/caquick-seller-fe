import {
  requestBrowserNotificationPermission,
  useBrowserNotificationPermission,
} from '@/shared/lib/browser-notification';
import { MenuRow, StatusChip } from '@/shared/ui';

import { SETTINGS_COPY as C } from '../model/copy';

/** 브라우저 알림 권한 행. 페이지가 브라우저 설정을 열 수 없어, 거부됐으면 허용하는 곳을 안내한다 */
export function PermissionRow() {
  const permission = useBrowserNotificationPermission();
  switch (permission) {
    case 'default':
      return (
        <MenuRow
          title={C.permission}
          description={C.webPermissionDescription}
          aux={C.turnOn}
          onPress={() => void requestBrowserNotificationPermission()}
        />
      );
    case 'granted':
      return (
        <MenuRow
          title={C.permission}
          description={C.webPermissionDescription}
          accessory={<StatusChip tone="mint" label={C.granted} />}
        />
      );
    case 'denied':
      return (
        <MenuRow
          title={C.permission}
          description={C.webDenied}
          accessory={<StatusChip tone="red" label={C.denied} />}
        />
      );
    case 'unsupported':
      return <MenuRow title={C.permission} description={C.webUnsupported} />;
  }
}
