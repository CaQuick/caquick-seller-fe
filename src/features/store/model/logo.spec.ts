import { ImageManipulator } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { HttpResponse, graphql } from 'msw';
import { Platform } from 'react-native';

import { type UploadDeps } from '@/shared/lib/upload';
import { mockFileSizes, mockUploads } from '@/test/mocks';
import { graphqlError } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';

import { centerSquare, pickLogo, uploadLogo } from './logo';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

/** manipulate 체인 기록: crop 영역과 saveAsync 옵션. 저장 결과는 마지막 crop 크기다 */
const mockManip = { crop: [] as { width: number; height: number }[], save: [] as unknown[] };
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const context = {
        crop: (rect: { width: number; height: number }) => {
          mockManip.crop.push(rect);
          return context;
        },
        renderAsync: () =>
          Promise.resolve({
            saveAsync: (options: unknown) => {
              mockManip.save.push(options);
              const { width, height } = mockManip.crop.at(-1)!;
              return Promise.resolve({ uri: 'blob:http://local.test/cropped', width, height });
            },
          }),
      };
      return context;
    }),
  },
}));

const image = { uri: 'file:///picked.heic', width: 3000, height: 3000 };
const SHRUNK = 'file:///cache/logo.jpg';

/** 축소는 upload.spec이 본다 — 여기서는 체인 순서와 STORE_IMAGE만 */
const deps = (upload?: () => Promise<{ status: number }>): UploadDeps => ({
  shrink: () => Promise.resolve(SHRUNK),
  createFile: (uri) => ({
    size: mockFileSizes.get(uri) ?? 0,
    upload: async (url) => {
      mockUploads.push({ uri, url, options: null });
      return upload ? upload() : { status: 200 };
    },
  }),
});

function presign(respond: 'ok' | 'fail' = 'ok') {
  const calls: unknown[] = [];
  server.use(
    graphql.mutation('SellerStoreCreateUploadUrl', ({ variables }) => {
      calls.push(variables.input);
      return respond === 'ok'
        ? HttpResponse.json({
            data: {
              sellerCreateUploadUrl: {
                uploadUrl: 'https://s3.test/put',
                publicUrl: 'https://cdn.test/logo.jpg',
              },
            },
          })
        : HttpResponse.json({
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
  return calls;
}

describe('uploadLogo', () => {
  beforeEach(() => mockFileSizes.set(SHRUNK, 2048));

  it('축소한 파일 크기로 STORE_IMAGE를 발급받아 PUT하고 publicUrl을 돌려준다', async () => {
    const calls = presign();
    await expect(uploadLogo(image, deps())).resolves.toBe('https://cdn.test/logo.jpg');
    expect(calls).toEqual([
      { purpose: 'STORE_IMAGE', contentType: 'image/jpeg', contentLength: 2048 },
    ]);
    expect(mockUploads).toEqual([{ uri: SHRUNK, url: 'https://s3.test/put', options: null }]);
  });

  it('발급이 실패하면 올리지 않고 서버 오류를 그대로 던진다', async () => {
    presign('fail');
    await expect(uploadLogo(image, deps())).rejects.toMatchObject({
      code: 'S3_PRESIGN_FAILED',
      message: '업로드 주소를 만들 수 없습니다.',
    });
    expect(mockUploads).toHaveLength(0);
  });

  it.each([
    ['스토리지가 5xx', () => Promise.resolve({ status: 500 }), { status: 500 }],
    ['연결 실패', () => Promise.reject(new Error('offline')), { classification: 'NETWORK' }],
  ])('PUT이 %s면 publicUrl을 돌려주지 않는다', async (_, upload, expected) => {
    presign();
    await expect(uploadLogo(image, deps(upload))).rejects.toMatchObject(expected);
  });
});

describe('centerSquare', () => {
  it.each([
    ['가로', 4000, 3000, { originX: 500, originY: 0, width: 3000, height: 3000 }],
    ['세로', 3000, 4000, { originX: 0, originY: 500, width: 3000, height: 3000 }],
    ['정사각', 800, 800, { originX: 0, originY: 0, width: 800, height: 800 }],
    ['차이가 홀수인 가로', 1001, 600, { originX: 200, originY: 0, width: 600, height: 600 }],
    ['차이가 홀수인 세로', 600, 1001, { originX: 0, originY: 200, width: 600, height: 600 }],
  ])('%s %d×%d에서 짧은 변 기준 가운데 정사각형을 고른다', (_, width, height, expected) => {
    expect(centerSquare({ width, height })).toEqual(expected);
  });
});

describe('pickLogo', () => {
  const picked = (asset: { uri: string; width: number; height: number }) =>
    jest
      .mocked(launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: false, assets: [asset] } as never);
  const cancelled = () =>
    jest
      .mocked(launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: true, assets: null } as never);

  beforeEach(() => {
    mockManip.crop = [];
    mockManip.save = [];
    jest.mocked(ImageManipulator.manipulate).mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  // 반증: 네이티브는 OS 자르기 화면의 결과를 그대로 쓴다
  it('네이티브는 정사각 편집으로 한 장 고르고 다시 자르지 않는다', async () => {
    picked({ uri: 'file:///a.jpg', width: 800, height: 600 });
    await expect(pickLogo()).resolves.toEqual({ uri: 'file:///a.jpg', width: 800, height: 600 });
    expect(launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }),
    );
    expect(ImageManipulator.manipulate).not.toHaveBeenCalled();
  });

  it('취소하면 null', async () => {
    cancelled();
    await expect(pickLogo()).resolves.toBeNull();
  });

  describe('웹', () => {
    beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));

    it('고른 사진을 가운데 정사각형으로 잘라 무손실 PNG로 돌려준다', async () => {
      picked({ uri: 'blob:http://local.test/a', width: 1200, height: 800 });
      await expect(pickLogo()).resolves.toEqual({
        uri: 'blob:http://local.test/cropped',
        width: 800,
        height: 800,
      });
      expect(ImageManipulator.manipulate).toHaveBeenCalledWith('blob:http://local.test/a');
      expect(mockManip.crop).toEqual([{ originX: 200, originY: 0, width: 800, height: 800 }]);
      expect(mockManip.save).toEqual([{ format: 'png' }]);
    });

    it('취소하면 자르지 않고 null', async () => {
      cancelled();
      await expect(pickLogo()).resolves.toBeNull();
      expect(ImageManipulator.manipulate).not.toHaveBeenCalled();
    });
  });
});
