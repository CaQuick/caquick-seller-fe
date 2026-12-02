import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, ScrollView } from 'react-native';

import { DetailGallery } from './detail-gallery';

const URLS = ['https://img/1.jpg', 'https://img/2.jpg', 'https://img/3.jpg'];
const WIDTH = 300;

const hero = () => screen.container.queryAll((n) => n.props.pagingEnabled === true)[0]!;
const thumb = (n: number) => screen.getByRole('button', { name: `${n}번째 이미지 보기` });
const at = (x: number) => ({ nativeEvent: { contentOffset: { x, y: 0 } } });

async function mount() {
  await render(<DetailGallery urls={URLS} />);
  await fireEvent(hero().parent!, 'layout', { nativeEvent: { layout: { width: WIDTH } } });
}

describe('DetailGallery 페이지 표시', () => {
  afterEach(() => jest.restoreAllMocks());

  it('네이티브: 넘기기가 멈추면(momentum 끝) 그 장을 고른다', async () => {
    await mount();
    expect(thumb(1)).toBeSelected();
    await fireEvent(hero(), 'momentumScrollEnd', at(WIDTH * 2));
    expect(thumb(3)).toBeSelected();
  });

  // 반증: 네이티브는 스크롤 중간 이벤트로 표시를 바꾸지 않는다(웹 보정이 새지 않는다)
  it('네이티브: onScroll로는 표시를 바꾸지 않는다', async () => {
    await mount();
    expect(hero().props.onScroll).toBeUndefined();
    await fireEvent(hero(), 'scroll', at(WIDTH));
    expect(thumb(1)).toBeSelected();
  });

  it('네이티브: 썸네일을 누르면 애니메이션으로 넘긴다', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await mount();
    await fireEvent.press(thumb(2));
    expect(thumb(2)).toBeSelected();
    expect(scrollTo).toHaveBeenLastCalledWith({ x: WIDTH, animated: true });
  });

  describe('웹', () => {
    beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));

    it('momentum 이벤트가 없어 스크롤 위치(onScroll)로 장을 고른다', async () => {
      await mount();
      expect(hero().props.onMomentumScrollEnd).toBeUndefined();
      await fireEvent(hero(), 'scroll', at(WIDTH * 2));
      expect(thumb(3)).toBeSelected();
      // 반 장 넘게 움직였으면 다음 장으로 반올림한다
      await fireEvent(hero(), 'scroll', at(WIDTH * 0.6));
      expect(thumb(2)).toBeSelected();
    });

    it('썸네일을 누르면 애니메이션 없이 바로 넘긴다', async () => {
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
      await mount();
      await fireEvent.press(thumb(3));
      expect(thumb(3)).toBeSelected();
      expect(scrollTo).toHaveBeenLastCalledWith({ x: WIDTH * 2, animated: false });
    });

    it('반증: 폭을 재기 전의 스크롤은 무시한다', async () => {
      await render(<DetailGallery urls={URLS} />);
      await fireEvent(hero(), 'scroll', at(WIDTH));
      expect(thumb(1)).toBeSelected();
    });
  });
});
