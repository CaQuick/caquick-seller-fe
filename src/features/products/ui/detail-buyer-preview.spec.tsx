import { screen, within } from '@testing-library/react-native';
import { delay, graphql } from 'msw';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';

import { BuyerPreview } from './detail-buyer-preview';

// jest는 네이티브로 해석한다 — 모달 내용이 폰 폭 열 안에 있는지 보려고 열만 웹 구현으로 바꾼다
jest.mock('@/shared/ui/phone-column', () =>
  jest.requireActual<object>('@/shared/ui/phone-column.web'),
);

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

describe('구매자 화면 모달(웹)', () => {
  // RN Modal은 document.body로 포털돼 루트의 폰 폭 열 밖에서 창 폭으로 그려진다
  it('모달 내용 전체가 폰 폭 열 안에 있다', async () => {
    server.use(graphql.query('SellerProductBuyerPreview', () => delay('infinite')));
    await renderWithProviders(
      <SafeAreaProvider initialMetrics={METRICS}>
        <BuyerPreview productId="7" visible onClose={jest.fn()} />
      </SafeAreaProvider>,
    );

    const column = screen.getByTestId('phone-column');
    expect(within(column).getByTestId('buyer-preview')).toBeTruthy();
    expect(within(column).getByText('구매자 화면')).toBeTruthy();
    // 열의 바깥 배경 View가 모달의 유일한 자식이다
    expect(column.parent?.parent?.children).toEqual([column.parent]);
  });
});
