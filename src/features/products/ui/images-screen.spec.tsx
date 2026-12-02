import { launchImageLibraryAsync } from 'expo-image-picker';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { HttpResponse, graphql } from 'msw';
import type * as MockReact from 'react';
import type * as MockRN from 'react-native';
import { Platform } from 'react-native';
import { toast } from 'sonner-native';

import { type SellerProductDetailQuery } from '@/graphql/generated/graphql';
import { mockFileSizes } from '@/test/mocks';
import { graphqlError } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';
import { createTestQueryClient, Providers } from '@/test/render';

import { IMAGES_COPY } from '../model/images-order';
import { ProductImagesScreen } from './images-screen';

jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
// expo-router testing-library가 reanimated를 mock으로 바꿔 sortables가 돌지 않는다 — 끌어 놓기는 뒤집기 버튼으로 흉내 낸다
interface MockGridProps {
  data: unknown[];
  keyExtractor: (item: unknown) => string;
  renderItem: (info: { item: unknown; index: number }) => MockReact.ReactNode;
  onDragEnd: (params: { data: unknown[] }) => void;
}
jest.mock('react-native-sortables', () => {
  const { createElement } = jest.requireActual<typeof MockReact>('react');
  const { Pressable, View } = jest.requireActual<typeof MockRN>('react-native');
  const Grid = ({ data, keyExtractor, renderItem, onDragEnd }: MockGridProps) =>
    createElement(
      View,
      null,
      ...data.map((item, index) =>
        createElement(View, { key: keyExtractor(item) }, renderItem({ item, index })),
      ),
      createElement(Pressable, {
        testID: 'reverse',
        onPress: () => onDragEnd({ data: [...data].reverse() }),
      }),
    );
  return { __esModule: true, default: { Grid } };
});
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: jest.fn(),
      renderAsync: () =>
        Promise.resolve({ saveAsync: () => Promise.resolve({ uri: 'file:///cache/p.jpg' }) }),
    }),
  },
}));

type Image = SellerProductDetailQuery['sellerProduct']['images'][number];
const img = (n: number): Image => ({ id: `i${n}`, imageUrl: `https://img/${n}.jpg`, sortOrder: n });

const FAIL = graphqlError({
  message: '이미지는 최소 1장 이상이어야 합니다.',
  code: 'PRODUCT_IMAGE_MIN_REQUIRED',
  classification: 'BAD_REQUEST',
  statusCode: 400,
});

/** 서버 상태를 들고 상세 조회·이미지 mutation에 답한다 */
function serve(initial: Image[], failDelete = false) {
  let images = initial;
  const calls: Record<string, Record<string, unknown>[]> = {};
  server.use(
    graphql.operation(({ operationName, variables }) => {
      (calls[operationName] ??= []).push(variables);
      switch (operationName) {
        case 'SellerProductDetail':
          return HttpResponse.json({
            data: {
              sellerProduct: {
                id: '7',
                name: '그림일기 케이크',
                description: null,
                purchaseNotice: null,
                regularPrice: 35000,
                salePrice: null,
                preparationTimeMinutes: 120,
                isActive: true,
                images,
                categories: [],
                tags: [],
                optionGroups: [],
                customTemplate: null,
              },
            },
          });
        case 'SellerProductReorderImages': {
          const ids = (variables.input as { imageIds: string[] }).imageIds;
          images = ids.map((id, i) => ({ ...images.find((x) => x.id === id)!, sortOrder: i }));
          return HttpResponse.json({ data: { sellerReorderProductImages: images } });
        }
        case 'SellerProductDeleteImage':
          if (failDelete) return HttpResponse.json({ data: null, errors: [FAIL] });
          images = images.filter((x) => x.id !== variables.imageId);
          return HttpResponse.json({ data: { sellerDeleteProductImage: true } });
        case 'SellerUploadsCreateUploadUrl': {
          const n = calls[operationName].length;
          return HttpResponse.json({
            data: {
              sellerCreateUploadUrl: {
                uploadUrl: `https://s3/${n}`,
                publicUrl: `https://cdn/${n}.jpg`,
              },
            },
          });
        }
        case 'SellerProductAddImage': {
          const url = (variables.input as { imageUrl: string }).imageUrl;
          const added = { id: `n${images.length}`, imageUrl: url, sortOrder: images.length };
          images = [...images, added];
          return HttpResponse.json({ data: { sellerAddProductImage: { id: added.id } } });
        }
        default:
          return undefined;
      }
    }),
  );
  return calls;
}

function open() {
  const queryClient = createTestQueryClient();
  return renderRouter(
    { 'products/[id]/images': ProductImagesScreen },
    {
      initialUrl: '/products/7/images',
      wrapper: ({ children }) => <Providers queryClient={queryClient}>{children}</Providers>,
    },
  );
}

const saveButton = () => screen.getByRole('button', { name: IMAGES_COPY.saveOrder });

describe('ProductImagesScreen', () => {
  beforeEach(() => {
    jest.mocked(toast.error).mockClear();
    jest.mocked(toast.success).mockClear();
    jest.mocked(launchImageLibraryAsync).mockClear();
    mockFileSizes.set('file:///cache/p.jpg', 2048);
  });

  it('첫 칸에 대표 배지를, 마지막 칸에 남은 수와 추가를 둔다. 순서를 안 바꾸면 저장을 막는다', async () => {
    serve([img(1), img(2), img(3)]);
    await open();
    expect(await screen.findByLabelText('상품 이미지 1')).toBeTruthy();
    expect(screen.getAllByText(IMAGES_COPY.cover)).toHaveLength(1);
    expect(screen.getByRole('button', { name: '이미지 추가 (3/6)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '상품 이미지 3 삭제' })).toBeTruthy();
    expect(saveButton()).toBeDisabled();
  });

  // 웹(react-native-web)은 hitSlop을 무시해 22px 원만 눌렸다
  it('반증: 삭제 ×는 22px 원 둘레의 투명 패딩까지 눌리고, 원의 자리와 네이티브 영역은 그대로다', async () => {
    serve([img(1), img(2)]);
    await open();
    const remove = await screen.findByRole('button', { name: '상품 이미지 2 삭제' });
    // 오른쪽·위 2 + 패딩 4 = 예전 원 위치 6(right-1.5)
    expect(remove.props.className).toBe('absolute right-0.5 top-0.5 p-1');
    expect(remove.children[0]).toHaveProp(
      'className',
      'h-[22px] w-[22px] items-center justify-center rounded-badge bg-dim',
    );
    // 30 + hitSlop 7×2 = 예전 22 + 11×2
    expect(remove).toHaveProp('hitSlop', 7);
  });

  it('끌어 놓은 뒤 순서 저장은 이미지 id 전체를 새 순서로 보낸다', async () => {
    const calls = serve([img(3), img(1), img(2)].map((x, i) => ({ ...x, sortOrder: i })));
    await open();
    await screen.findByLabelText('상품 이미지 1');
    await fireEvent.press(screen.getByTestId('reverse'));
    expect(saveButton()).toBeEnabled();
    await fireEvent.press(saveButton());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(IMAGES_COPY.orderSaved));
    // 추가 칸은 끌어도 순서에 섞이지 않는다
    expect(calls.SellerProductReorderImages).toEqual([
      { input: { productId: '7', imageIds: ['i2', 'i1', 'i3'] } },
    ]);
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it('삭제는 바로 보내고 다시 불러온다', async () => {
    const calls = serve([img(1), img(2)]);
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '상품 이미지 2 삭제' }));
    await waitFor(() => expect(screen.queryByLabelText('상품 이미지 2')).toBeNull());
    expect(calls.SellerProductDeleteImage).toEqual([{ imageId: 'i2' }]);
    // 남은 1장은 지울 수 없다
    expect(screen.queryByRole('button', { name: '상품 이미지 1 삭제' })).toBeNull();
    expect(screen.getByText(IMAGES_COPY.lastImage)).toBeTruthy();
  });

  it('삭제가 거절되면 이유를 알리고 그대로 둔다', async () => {
    serve([img(1), img(2)], true);
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '상품 이미지 2 삭제' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('이미지는 최소 1장 이상이어야 합니다.'),
    );
    expect(screen.getByLabelText('상품 이미지 2')).toBeTruthy();
  });

  it('선택기가 실패하면 토스트로 알리고 아무것도 올리지 않는다', async () => {
    const calls = serve([img(1), img(2)]);
    jest.mocked(launchImageLibraryAsync).mockRejectedValueOnce(new Error('Unsupported file type'));
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '이미지 추가 (2/6)' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('사진을 열 수 없습니다. 다른 파일을 골라 주세요.'),
    );
    expect(calls.SellerUploadsCreateUploadUrl).toBeUndefined();
    expect(screen.queryByLabelText(/처리 중/)).toBeNull();
  });

  describe('웹', () => {
    afterEach(() => jest.restoreAllMocks());

    it('열지 못한 사진(0×0)은 사진을 열 수 없다고 알리고 올리지 않고 칸을 거둔다', async () => {
      const calls = serve([img(1), img(2)]);
      jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'blob:http://local.test/a', width: 0, height: 0 }],
      } as never);
      await open();
      const add = await screen.findByRole('button', { name: '이미지 추가 (2/6)' });
      jest.replaceProperty(Platform, 'OS', 'web');
      await fireEvent.press(add);
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('사진을 열 수 없습니다. 다른 파일을 골라 주세요.'),
      );
      expect(calls.SellerUploadsCreateUploadUrl).toBeUndefined();
      await waitFor(() => expect(screen.queryByLabelText('상품 이미지 3')).toBeNull());
    });
  });

  it('올리는 동안 칸을 처리 중으로 두고, 실패하면 알린 뒤 칸을 거둔다', async () => {
    serve([img(1), img(2)]);
    let respond!: () => void;
    const gate = new Promise<void>((resolve) => (respond = resolve));
    server.use(
      graphql.mutation('SellerUploadsCreateUploadUrl', async () => {
        await gate;
        return HttpResponse.json({
          data: null,
          errors: [
            graphqlError({
              message: '업로드 주소를 만들 수 없습니다.',
              code: 'S3_PRESIGN_FAILED',
              classification: 'INTERNAL_SERVER_ERROR',
              statusCode: 503,
            }),
          ],
        });
      }),
    );
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///a.jpg', width: 800, height: 800 }],
    } as never);
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: '이미지 추가 (2/6)' }));
    expect(await screen.findByLabelText('상품 이미지 3 처리 중')).toBeTruthy();
    respond();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('업로드 주소를 만들 수 없습니다.'),
    );
    await waitFor(() => expect(screen.queryByLabelText('상품 이미지 3')).toBeNull());
  });

  it('추가는 남은 칸만큼 골라 올린 뒤 등록하고, 끌어 둔 순서는 지킨다', async () => {
    const calls = serve([1, 2, 3, 4].map(img));
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri: 'file:///a.jpg', width: 800, height: 800 },
        { uri: 'file:///b.jpg', width: 800, height: 800 },
      ],
    } as never);
    await open();
    await screen.findByLabelText('상품 이미지 1');
    await fireEvent.press(screen.getByTestId('reverse'));
    await fireEvent.press(screen.getByRole('button', { name: '이미지 추가 (4/6)' }));
    expect(jest.mocked(launchImageLibraryAsync).mock.calls[0]?.[0]).toMatchObject({
      selectionLimit: 2,
    });
    await waitFor(() => expect(screen.getByLabelText('상품 이미지 6')).toBeTruthy());
    expect(calls.SellerProductAddImage?.map((v) => v.input)).toEqual([
      { productId: '7', imageUrl: 'https://cdn/1.jpg' },
      { productId: '7', imageUrl: 'https://cdn/2.jpg' },
    ]);
    expect(screen.queryByRole('button', { name: /이미지 추가/ })).toBeNull();
    await fireEvent.press(saveButton());
    await waitFor(() => expect(calls.SellerProductReorderImages).toHaveLength(1));
    expect(calls.SellerProductReorderImages?.[0]).toEqual({
      input: { productId: '7', imageIds: ['i4', 'i3', 'i2', 'i1', 'n4', 'n5'] },
    });
  });
});
