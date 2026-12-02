import { type BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { logout, useSellerMe } from '@/features/auth';
import { Button, ConfirmSheet, MenuGroup, MenuRow, SectionHeader, showToast } from '@/shared/ui';

import { settingsStoreQueryOptions } from '../api/store-name';
import { SETTINGS_COPY as C } from '../model/copy';
import { useUpdateCheck } from '../model/use-update-check';
import { PermissionRow } from './permission-row';

const VERSION = C.build(
  Constants.expoConfig?.version ?? '',
  Constants.platform?.ios?.buildNumber ??
    Constants.platform?.android?.versionCode?.toString() ??
    null,
);

/** 설정: 계정(읽기 전용 + 비밀번호 변경)·앱(버전·업데이트·알림 권한)·로그아웃 */
export function SettingsScreen() {
  const me = useSellerMe();
  const store = useQuery(settingsStoreQueryOptions());
  const update = useUpdateCheck();
  const logoutSheet = useRef<BottomSheetModal>(null);
  const [leaving, setLeaving] = useState(false);

  const confirmLogout = () => {
    setLeaving(true);
    // 끝나면 세션 가드가 로그인 화면으로 보낸다. 웹은 서버가 세션을 끝내지 못하면 남겨 두고 던진다
    logout().catch(() => {
      setLeaving(false);
      showToast.error(C.logoutFailed);
    });
  };

  return (
    <ScrollView className="flex-1 bg-bg" contentContainerClassName="px-5 pb-8">
      <SectionHeader title={C.account} />
      <MenuGroup>
        <MenuRow title={C.username} aux={me.data?.username ?? undefined} />
        <MenuRow
          title={C.displayName}
          aux={me.data?.displayName ?? me.data?.username ?? undefined}
        />
        <MenuRow title={C.storeName} aux={store.data?.storeName} />
        <MenuRow
          title={C.changePassword}
          onPress={() => router.push('/settings/change-password')}
        />
      </MenuGroup>
      <SectionHeader title={C.app} />
      <MenuGroup>
        <MenuRow title={C.version} aux={VERSION} />
        <MenuRow title={C.updateCheck} description={update.description} onPress={update.onPress} />
        <PermissionRow />
      </MenuGroup>
      <Button
        title={C.logout}
        variant="dangerOutline"
        onPress={() => logoutSheet.current?.present()}
        className="mt-7"
      />
      <Text className="mt-4 text-center font-sans text-xs tracking-tight text-muted">
        {C.contact}
      </Text>
      <ConfirmSheet
        ref={logoutSheet}
        title={C.logoutTitle}
        description={C.logoutDescription}
        confirmLabel={C.logout}
        onConfirm={confirmLogout}
        loading={leaving}
      />
    </ScrollView>
  );
}
