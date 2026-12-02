import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { delay, graphql } from 'msw';

import { gqlOk } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';
import { Providers } from '@/test/render';

import { StorePreviewScreen } from './preview-screen';

// jest는 네이티브로 해석한다 — 모달 내용이 폰 폭 열 안에 있는지 보려고 열만 웹 구현으로 바꾼다
jest.mock('@/shared/ui/phone-column', () =>
  jest.requireActual<object>('@/shared/ui/phone-column.web'),
);

const PRODUCT = {
  id: '10',
  name: '그림일기 케이크',
  thumbnailUrl: null,
  regularPrice: 35000,
  salePrice: null,
  discountRate: 0,
};

describe('매장 미리보기의 상품 모달(웹)', () => {
  // RN Modal은 document.body로 포털돼 루트의 폰 폭 열 밖에서 창 폭으로 그려진다
  it('모달 내용 전체가 폰 폭 열 안에 있다', async () => {
    server.use(
      gqlOk('SellerStoreMyStore', {
        sellerMyStore: { id: '3', isActive: true, profileImageUrl: null },
      }),
      gqlOk('SellerStorePreviewDetail', {
        storeDetail: {
          id: '3',
          storeName: '해즈 케이크',
          regionLabel: null,
          ratingAverage: 4.8,
          reviewCount: 128,
          images: [],
        },
        storeProductCategories: [],
      }),
      gqlOk('SellerStorePreviewProducts', {
        storeProducts: {
          items: [{ product: PRODUCT }],
          totalCount: 1,
          hasMore: false,
          nextCursor: null,
        },
      }),
      graphql.query('SellerStorePreviewProduct', () => delay('infinite')),
    );
    await renderRouter(
      { 'store/preview': StorePreviewScreen },
      { initialUrl: '/store/preview', wrapper: Providers },
    );
    expect(screen.queryByTestId('phone-column')).toBeNull();

    await fireEvent.press(await screen.findByRole('button', { name: '그림일기 케이크 미리보기' }));
    const column = screen.getByTestId('phone-column');
    expect(within(column).getByTestId('product-preview')).toBeTruthy();
    expect(within(column).getByText('상품 미리보기')).toBeTruthy();
    // 열의 바깥 배경 View가 모달의 유일한 자식이다
    expect(column.parent?.parent?.children).toEqual([column.parent]);
  });
});
