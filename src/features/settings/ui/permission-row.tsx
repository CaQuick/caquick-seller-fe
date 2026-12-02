import { useQuery } from '@tanstack/react-query';
import { Linking, Pressable, Text, View } from 'react-native';

import { pushPermissionQueryOptions } from '@/features/push';
import { colors } from '@/shared/config/tokens';
import { Icon, StatusChip } from '@/shared/ui';

import { SETTINGS_COPY as C } from '../model/copy';

/** 알림 권한 행: OS 권한을 읽기만 하고, 누르면 시스템 설정으로 보낸다. 웹은 permission-row.web.tsx */
export function PermissionRow() {
  const { data: granted } = useQuery(pushPermissionQueryOptions());
  const state = granted === undefined ? undefined : granted ? C.granted : C.denied;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[C.permission, state, granted === false && C.openSettings]
        .filter(Boolean)
        .join(', ')}
      onPress={() => void Linking.openSettings()}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
    >
      <View className="flex-1">
        <Text className="font-sans text-md font-medium tracking-tight text-text">
          {C.permission}
        </Text>
        <Text className="mt-0.5 font-sans text-xs tracking-tight text-muted">
          {C.permissionDescription}
        </Text>
      </View>
      {state ? (
        <View className="flex-row items-center gap-2">
          <StatusChip tone={granted ? 'mint' : 'red'} label={state} />
          {granted ? null : (
            <Text className="font-sans text-base font-medium tracking-tight text-primary-strong">
              {C.openSettings}
            </Text>
          )}
        </View>
      ) : null}
      <Icon name="chevronRight" size={16} color={colors.chevron} strokeWidth={2.5} />
    </Pressable>
  );
}
