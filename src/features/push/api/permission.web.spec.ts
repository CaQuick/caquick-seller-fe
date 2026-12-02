import * as Notifications from 'expo-notifications';

import { createTestQueryClient } from '@/test/render';

import * as native from './permission';
import { pushPermissionQueryOptions } from './permission.web';

describe('pushPermissionQueryOptions(웹)', () => {
  // 반증: 네이티브 짝은 OS 권한을 읽는다 — 웹 짝만 expo-notifications에 닿지 않는다
  it('OS 권한을 읽지 않고 푸시 권한 없음으로 답한다', async () => {
    const client = createTestQueryClient();
    expect(await client.fetchQuery(pushPermissionQueryOptions())).toBe(false);
    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(pushPermissionQueryOptions().queryKey).toEqual(
      native.pushPermissionQueryOptions().queryKey,
    );
    await client.fetchQuery(native.pushPermissionQueryOptions());
    expect(Notifications.getPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});
