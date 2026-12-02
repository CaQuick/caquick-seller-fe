import { queryOptions } from '@tanstack/react-query';

import { pushKeys } from './queryKeys';

/**
 * 웹은 OS 푸시가 없어 늘 false다(브라우저 알림 권한은 shared/lib/browser-notification).
 * expo-notifications는 불러오기만 해도 웹에서 경고를 내 웹 번들에서 뺀다
 */
export const pushPermissionQueryOptions = () =>
  queryOptions({ queryKey: pushKeys.permission(), queryFn: () => false, staleTime: 0 });
