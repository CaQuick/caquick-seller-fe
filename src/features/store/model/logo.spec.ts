import { launchImageLibraryAsync } from 'expo-image-picker';
import { HttpResponse, graphql } from 'msw';
import { Platform } from 'react-native';

import { type CropRect, type PickedImage, type UploadDeps } from '@/shared/lib/upload';
import { mockFileSizes, mockUploads } from '@/test/mocks';
import { graphqlError } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';

import { centerSquare, pickLogo, uploadLogo } from './logo';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const image = { uri: 'file:///picked.heic', width: 3000, height: 3000 };
const SHRUNK = 'file:///cache/logo.jpg';

/** 축소는 upload.spec이 본다 — 여기서는 자를 영역·체인 순서·STORE_IMAGE만 */
const shrink = jest.fn((_image: PickedImage, _crop?: CropRect) => Promise.resolve(SHRUNK));
const deps = (upload?: () => Promise<{ status: number }>): UploadDeps => ({
  shrink,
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
  beforeEach(() => {
    mockFileSizes.set(SHRUNK, 2048);
    shrink.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  const wide = { uri: 'blob:http://local.test/a', width: 1200, height: 800 };

  // 반증: 네이티브는 OS 자르기 화면의 결과를 그대로 쓴다
  it('네이티브는 고른 사진을 자르지 않고 축소한다', async () => {
    presign();
    await uploadLogo(wide, deps());
    expect(shrink).toHaveBeenCalledWith(wide, undefined);
  });

  it('웹은 축소하면서 가운데 정사각형으로 자른다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    presign();
    await expect(uploadLogo(wide, deps())).resolves.toBe('https://cdn.test/logo.jpg');
    expect(shrink).toHaveBeenCalledWith(wide, {
      originX: 200,
      originY: 0,
      width: 800,
      height: 800,
    });
  });

  it('웹에서 자르기·축소가 사진을 열지 못하면 사진을 열 수 없다고 알리고 발급받지 않는다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const calls = presign();
    shrink.mockRejectedValueOnce({ tagName: 'CANVAS' });
    await expect(uploadLogo(wide, deps())).rejects.toMatchObject({
      classification: 'BAD_USER_INPUT',
      message: '사진을 열 수 없습니다. 다른 파일을 골라 주세요.',
    });
    expect(calls).toEqual([]);
  });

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
  afterEach(() => jest.restoreAllMocks());

  it.each(['ios', 'web'] as const)(
    '%s: 정사각 편집으로 한 장 골라 그대로 돌려준다(웹 자르기는 업로드에서)',
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'blob:http://local.test/a', width: 1200, height: 800 }],
      } as never);
      await expect(pickLogo()).resolves.toEqual({
        uri: 'blob:http://local.test/a',
        width: 1200,
        height: 800,
      });
      expect(launchImageLibraryAsync).toHaveBeenCalledWith(
        expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }),
      );
    },
  );

  it('취소하면 null', async () => {
    jest
      .mocked(launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: true, assets: null } as never);
    await expect(pickLogo()).resolves.toBeNull();
  });

  it('선택기가 실패하면 ApiError로 알린다', async () => {
    jest.mocked(launchImageLibraryAsync).mockRejectedValueOnce(new Error('Unsupported file type'));
    await expect(pickLogo()).rejects.toMatchObject({
      classification: 'BAD_USER_INPUT',
      message: '사진을 열 수 없습니다. 다른 파일을 골라 주세요.',
    });
  });
});
