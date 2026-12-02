import { Platform } from 'react-native';

import { SETTINGS_COPY } from './copy';

describe('로그아웃 확인 문구', () => {
  afterEach(() => jest.restoreAllMocks());

  it('앱은 기기의 로그인 정보와 푸시 알림을 안내한다', () => {
    expect(SETTINGS_COPY.logoutDescription).toBe(
      '이 기기의 로그인 정보가 삭제되고\n새 주문·문의 푸시 알림을 받지 않아요',
    );
  });

  // 반증: 웹은 푸시가 없다 — 읽을 때의 플랫폼을 따른다
  it('웹은 이 브라우저의 알림을 안내한다', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(SETTINGS_COPY.logoutDescription).toBe(
      '로그아웃하면 이 브라우저에서\n새 주문·문의 알림을 받지 않아요',
    );
  });
});
