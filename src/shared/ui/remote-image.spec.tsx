import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { RemoteImage } from './remote-image';

describe('RemoteImage', () => {
  afterEach(() => jest.restoreAllMocks());

  it('원격 URL을 cover·메모리/디스크 캐시로 그리고 접근성 라벨을 유지한다', async () => {
    await render(<RemoteImage uri="https://img/1.jpg" accessibilityLabel="매장 로고" />);
    const image = screen.getByLabelText('매장 로고');
    expect(image).toHaveProp('source', [{ uri: 'https://img/1.jpg' }]);
    expect(image).toHaveProp('contentFit', 'cover');
    expect(image).toHaveProp('cachePolicy', 'memory-disk');
  });

  // 켜 두면 웹에서 사진 칸을 마우스로 끌 때 브라우저 기본 드래그가 시작돼 정렬 제스처가 취소된다(pointercancel)
  it('웹은 <img> 기본 드래그를 끈다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<RemoteImage uri="https://img/1.jpg" accessibilityLabel="상품 이미지" />);
    expect(screen.getByLabelText('상품 이미지')).toHaveProp('draggable', false);
  });

  it('반증: 네이티브에는 웹 전용 draggable을 넘기지 않는다', async () => {
    await render(<RemoteImage uri="https://img/1.jpg" accessibilityLabel="상품 이미지" />);
    expect(screen.getByLabelText('상품 이미지').props).not.toHaveProperty('draggable');
  });
});
