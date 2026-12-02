import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Platform } from 'react-native';

import { mockFileSizes, mockUploads } from '@/test/mocks';

import {
  launchLibrary,
  type PickedImage,
  type Presign,
  type PresignInput,
  targetSize,
  uploadImage,
} from './upload';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

/** manipulate 체인 기록: 호출 순서(ops), resize 인자, saveAsync 옵션 */
const manip = { ops: [] as unknown[], resize: [] as unknown[], save: [] as unknown[] };
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const context: {
        crop: (rect: unknown) => unknown;
        resize: (size: unknown) => unknown;
        renderAsync: () => Promise<unknown>;
      } = {
        crop: (rect) => {
          manip.ops.push({ crop: rect });
          return context;
        },
        resize: (size) => {
          manip.ops.push({ resize: size });
          manip.resize.push(size);
          return context;
        },
        renderAsync: () =>
          Promise.resolve({
            saveAsync: (options: unknown) => {
              manip.ops.push({ save: options });
              manip.save.push(options);
              return Promise.resolve({ uri: 'file:///cache/shrunk.jpg', width: 1, height: 1 });
            },
          }),
      };
      return context;
    }),
  },
}));

const image = (width: number, height: number): PickedImage => ({
  uri: 'file:///picked.heic',
  width,
  height,
});
const presignOk = () =>
  jest.fn((_input: PresignInput) =>
    Promise.resolve({ uploadUrl: 'https://s3.test/put', publicUrl: 'https://cdn.test/a.jpg' }),
  );

describe('targetSize', () => {
  it.each([
    [1600, 1200, null],
    [800, 600, null],
    [3200, 2400, { width: 1600 }],
    [2400, 3200, { height: 1600 }],
    [1601, 1601, { width: 1600 }],
  ])('%d×%d → %p', (w, h, expected) => {
    expect(targetSize(image(w, h))).toEqual(expected);
  });
});

describe('launchLibrary', () => {
  it('선택 결과를 그대로 돌려준다', async () => {
    const result = { canceled: true as const, assets: null };
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce(result);
    await expect(launchLibrary({ mediaTypes: ['images'] })).resolves.toBe(result);
  });

  it('선택기가 실패하면(웹에서 사진으로 읽지 못한 파일 등) BAD_USER_INPUT ApiError로 바꾼다', async () => {
    jest
      .mocked(launchImageLibraryAsync)
      .mockRejectedValueOnce(new Error('Unsupported file type: application/pdf'));
    await expect(launchLibrary({ mediaTypes: ['images'] })).rejects.toMatchObject({
      name: 'ApiError',
      classification: 'BAD_USER_INPUT',
      message: '사진을 열 수 없습니다. 다른 파일을 골라 주세요.',
    });
  });
});

describe('uploadImage', () => {
  beforeEach(() => {
    manip.ops = [];
    manip.resize = [];
    manip.save = [];
    jest.mocked(ImageManipulator.manipulate).mockClear();
  });

  it('축소(JPEG 0.85) → 축소 파일 크기로 presign → PUT BINARY_CONTENT → publicUrl', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 1234);
    const presign = presignOk();
    await expect(uploadImage('PRODUCT_IMAGE', image(4000, 3000), presign)).resolves.toBe(
      'https://cdn.test/a.jpg',
    );
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///picked.heic');
    expect(manip.resize).toEqual([{ width: 1600 }]);
    expect(manip.save).toEqual([{ format: SaveFormat.JPEG, compress: 0.85 }]);
    expect(presign).toHaveBeenCalledWith({
      purpose: 'PRODUCT_IMAGE',
      contentType: 'image/jpeg',
      contentLength: 1234,
    });
    expect(mockUploads).toEqual([
      {
        uri: 'file:///cache/shrunk.jpg',
        url: 'https://s3.test/put',
        options: {
          httpMethod: 'PUT',
          uploadType: 0,
          headers: { 'Content-Type': 'image/jpeg' },
        },
      },
    ]);
  });

  it('자를 영역을 주면 자른 뒤 그 크기 기준으로 줄이고 JPEG로 한 번만 저장한다', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 10);
    const crop = { originX: 500, originY: 0, width: 3000, height: 3000 };
    await uploadImage('STORE_IMAGE', image(4000, 3000), presignOk(), undefined, crop);
    expect(manip.ops).toEqual([
      { crop },
      { resize: { width: 1600 } },
      { save: { format: SaveFormat.JPEG, compress: 0.85 } },
    ]);
  });

  it('잘라서 1600 이하면 줄이지 않는다', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 10);
    const crop = { originX: 200, originY: 0, width: 800, height: 800 };
    await uploadImage('STORE_IMAGE', image(1200, 800), presignOk(), undefined, crop);
    expect(manip.ops).toEqual([{ crop }, { save: { format: SaveFormat.JPEG, compress: 0.85 } }]);
  });

  it('작은 이미지는 resize 없이 JPEG로만 다시 저장한다', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 10);
    await uploadImage('STORE_IMAGE', image(1000, 500), presignOk());
    expect(manip.resize).toEqual([]);
    expect(manip.save).toHaveLength(1);
  });

  it('반증: presign은 원본이 아니라 축소된 파일 크기로 요청한다', async () => {
    mockFileSizes.set('file:///picked.heic', 9_000_000);
    mockFileSizes.set('file:///cache/shrunk.jpg', 777);
    const presign = presignOk();
    await uploadImage('PRODUCT_IMAGE', image(5000, 5000), presign);
    expect(presign.mock.calls[0]![0]).toMatchObject({ contentLength: 777 });
  });

  it.each([
    ['빈 파일', 0, '빈 파일입니다.'],
    ['5MB 초과', 5 * 1024 * 1024 + 1, '5MB 이하만 올릴 수 있습니다.'],
  ])('%s은 presign 전에 BAD_USER_INPUT', async (_, size, message) => {
    mockFileSizes.set('file:///cache/shrunk.jpg', size);
    const presign = presignOk();
    await expect(uploadImage('PRODUCT_IMAGE', image(100, 100), presign)).rejects.toMatchObject({
      classification: 'BAD_USER_INPUT',
      message,
    });
    expect(presign).not.toHaveBeenCalled();
    expect(mockUploads).toEqual([]);
  });

  it('PUT 실패·네트워크 오류는 ApiError', async () => {
    const deps = (upload: () => Promise<{ status: number }>) => ({
      shrink: () => Promise.resolve('file:///x.jpg'),
      createFile: () => ({ size: 10, upload }),
    });
    await expect(
      uploadImage(
        'PRODUCT_IMAGE',
        image(1, 1),
        presignOk(),
        deps(() => Promise.resolve({ status: 403 })),
      ),
    ).rejects.toMatchObject({ status: 403, classification: 'INTERNAL_SERVER_ERROR' });
    await expect(
      uploadImage(
        'PRODUCT_IMAGE',
        image(1, 1),
        presignOk(),
        deps(() => Promise.reject(new Error('net'))),
      ),
    ).rejects.toMatchObject({ classification: 'NETWORK' });
  });

  it('presign 실패는 그대로 올라가고 PUT하지 않는다', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 10);
    const presign: Presign = () => Promise.reject(new Error('presign'));
    await expect(uploadImage('PRODUCT_IMAGE', image(1, 1), presign)).rejects.toThrow('presign');
    expect(mockUploads).toEqual([]);
  });

  describe('열지 못한 사진', () => {
    const UNREADABLE = {
      name: 'ApiError',
      classification: 'BAD_USER_INPUT',
      message: '사진을 열 수 없습니다. 다른 파일을 골라 주세요.',
    };
    // 웹 manipulator는 디코드하지 못한 사진에서 Error가 아니라 canvas로 reject한다
    const canvas = { tagName: 'CANVAS' };
    const manipulateOnce = (context: object) =>
      jest.mocked(ImageManipulator.manipulate).mockReturnValueOnce(context as never);
    afterEach(() => jest.restoreAllMocks());

    it('웹에서 디코드에 실패하면 선택기 실패와 같은 ApiError로 알리고 presign하지 않는다', async () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      manipulateOnce({ renderAsync: jest.fn().mockRejectedValue(canvas) });
      const presign = presignOk();
      await expect(uploadImage('PRODUCT_IMAGE', image(800, 600), presign)).rejects.toMatchObject(
        UNREADABLE,
      );
      expect(presign).not.toHaveBeenCalled();
      expect(mockUploads).toEqual([]);
    });

    it('웹에서 자르기 체인의 저장이 실패해도 같은 ApiError다', async () => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const context: object = {
        crop: () => context,
        renderAsync: () =>
          Promise.resolve({ saveAsync: () => Promise.reject(new Error('Unable to save image')) }),
      };
      manipulateOnce(context);
      const crop = { originX: 0, originY: 0, width: 600, height: 600 };
      await expect(
        uploadImage('STORE_IMAGE', image(800, 600), presignOk(), undefined, crop),
      ).rejects.toMatchObject(UNREADABLE);
    });

    it.each([
      [0, 0],
      [0, 600],
      [800, 0],
    ])('웹 선택기가 %d×%d로 돌려준 사진은 축소 전에 같은 ApiError다', async (w, h) => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const presign = presignOk();
      await expect(uploadImage('PRODUCT_IMAGE', image(w, h), presign)).rejects.toMatchObject(
        UNREADABLE,
      );
      expect(ImageManipulator.manipulate).not.toHaveBeenCalled();
      expect(presign).not.toHaveBeenCalled();
    });

    // 반증: 네이티브는 바꾸지 않는다 — 축소 실패는 그대로, 0×0도 축소를 시도한다
    it('네이티브는 축소 실패를 그대로 던진다', async () => {
      manipulateOnce({ renderAsync: jest.fn().mockRejectedValue(canvas) });
      await expect(uploadImage('PRODUCT_IMAGE', image(800, 600), presignOk())).rejects.toBe(canvas);
    });

    it('네이티브는 0×0이어도 축소해 올린다', async () => {
      mockFileSizes.set('file:///cache/shrunk.jpg', 10);
      await expect(uploadImage('PRODUCT_IMAGE', image(0, 0), presignOk())).resolves.toBe(
        'https://cdn.test/a.jpg',
      );
      expect(ImageManipulator.manipulate).toHaveBeenCalledTimes(1);
    });
  });
});
