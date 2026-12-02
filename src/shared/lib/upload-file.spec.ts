import { File } from 'expo-file-system';
import { http, HttpResponse } from 'msw';

import { mockFileSizes, mockUploads } from '@/test/mocks';
import { server } from '@/test/msw/server';

import { type PresignInput, uploadImage } from './upload';
import type * as Native from './upload-file';
import { createUploadFile as createWebFile } from './upload-file.web';

// uploadImage의 기본 경로를 웹 구현으로 돌린다. 네이티브 구현은 requireActual로 따로 본다
jest.mock('./upload-file', () => jest.requireActual<object>('./upload-file.web'));
const native = jest.requireActual<typeof Native>('./upload-file');

// 웹 축소 결과는 blob: URL이지만 jest의 URL·fetch는 blob:을 다루지 못해 MSW가 주는 주소로 대신한다
const SHRUNK = 'http://local.test/shrunk.jpg';
const RENDERED = 'blob:http://local.test/rendered';
const PUT_URL = 'https://s3.test/put';

/** 웹 manipulator처럼 renderAsync가 PNG blob: URL(uri)을, saveAsync가 축소 결과 uri를 준다 */
const mockSave = jest.fn(() => Promise.resolve({ uri: SHRUNK, width: 100, height: 100 }));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      renderAsync: () =>
        Promise.resolve({ uri: 'blob:http://local.test/rendered', saveAsync: mockSave }),
    }),
  },
}));

// Content-Type 없이 준다 — PUT의 Content-Type이 Blob 타입이 아니라 넘긴 헤더에서 오는지 보려고
function serveShrunk(bytes: Uint8Array) {
  server.use(http.get(SHRUNK, () => new HttpResponse(bytes)));
}

function storage(respond: () => Response = () => new HttpResponse(null, { status: 200 })) {
  const puts: { method: string; contentType: string | null; body: number[] }[] = [];
  server.use(
    http.put(PUT_URL, async ({ request }) => {
      puts.push({
        method: request.method,
        contentType: request.headers.get('content-type'),
        body: [...new Uint8Array(await request.arrayBuffer())],
      });
      return respond();
    }),
  );
  return puts;
}

const presignOk = () =>
  jest.fn((_input: PresignInput) =>
    Promise.resolve({ uploadUrl: PUT_URL, publicUrl: 'https://cdn.test/a.jpg' }),
  );
const image = { uri: 'blob:http://local.test/picked', width: 100, height: 100 };
const webDeps = { shrink: () => Promise.resolve(SHRUNK), createFile: createWebFile };

describe('웹 업로드', () => {
  it('축소 결과를 Blob으로 읽어 그 크기로 presign하고 같은 바이트를 JPEG로 PUT한다', async () => {
    serveShrunk(new Uint8Array([7, 8, 9]));
    const puts = storage();
    const presign = presignOk();
    await expect(uploadImage('PRODUCT_IMAGE', image, presign, webDeps)).resolves.toBe(
      'https://cdn.test/a.jpg',
    );
    expect(presign).toHaveBeenCalledWith({
      purpose: 'PRODUCT_IMAGE',
      contentType: 'image/jpeg',
      contentLength: 3,
    });
    expect(puts).toEqual([{ method: 'PUT', contentType: 'image/jpeg', body: [7, 8, 9] }]);
  });

  it.each([
    ['크기 0', 0, '빈 파일입니다.'],
    ['5MB 초과', 5 * 1024 * 1024 + 1, '5MB 이하만 올릴 수 있습니다.'],
  ])('%s이면 presign 전에 BAD_USER_INPUT', async (_, size, message) => {
    serveShrunk(new Uint8Array(size));
    const puts = storage();
    const presign = presignOk();
    await expect(uploadImage('STORE_IMAGE', image, presign, webDeps)).rejects.toMatchObject({
      classification: 'BAD_USER_INPUT',
      message,
    });
    expect(presign).not.toHaveBeenCalled();
    expect(puts).toEqual([]);
  });

  it('presign 실패는 그대로 올라가고 PUT하지 않는다', async () => {
    serveShrunk(new Uint8Array([1]));
    const puts = storage();
    await expect(
      uploadImage('PRODUCT_IMAGE', image, () => Promise.reject(new Error('presign')), webDeps),
    ).rejects.toThrow('presign');
    expect(puts).toEqual([]);
  });

  it('PUT 비2xx는 그 status를 담은 INTERNAL_SERVER_ERROR', async () => {
    serveShrunk(new Uint8Array([1]));
    storage(() => new HttpResponse(null, { status: 403 }));
    await expect(uploadImage('PRODUCT_IMAGE', image, presignOk(), webDeps)).rejects.toMatchObject({
      classification: 'INTERNAL_SERVER_ERROR',
      status: 403,
      message: '이미지 업로드 실패 (403)',
    });
  });

  it('PUT 연결 실패는 NETWORK', async () => {
    serveShrunk(new Uint8Array([1]));
    storage(() => HttpResponse.error());
    await expect(uploadImage('PRODUCT_IMAGE', image, presignOk(), webDeps)).rejects.toMatchObject({
      classification: 'NETWORK',
      status: 0,
    });
  });
});

describe('웹 blob: URL 해제', () => {
  let revoke: jest.SpyInstance;
  beforeEach(() => {
    revoke = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });
  afterEach(() => revoke.mockRestore());
  const revoked = () => revoke.mock.calls.map(([uri]) => uri as string);

  it('렌더 PNG는 저장 직후, 축소 결과는 읽은 직후 놓고 고른 원본 uri는 미리보기에 쓰므로 두고 간다', async () => {
    serveShrunk(new Uint8Array([1, 2]));
    const puts = storage();
    await expect(uploadImage('PRODUCT_IMAGE', image, presignOk())).resolves.toBe(
      'https://cdn.test/a.jpg',
    );
    expect(revoked()).toEqual([RENDERED, SHRUNK]);
    expect(puts).toHaveLength(1);
  });

  it('축소 결과를 읽다 실패해도 놓는다', async () => {
    server.use(http.get(SHRUNK, () => HttpResponse.error()));
    const presign = presignOk();
    await expect(uploadImage('PRODUCT_IMAGE', image, presign)).rejects.toThrow();
    expect(revoked()).toEqual([RENDERED, SHRUNK]);
    expect(presign).not.toHaveBeenCalled();
  });

  it('저장이 실패해도 렌더 PNG를 놓는다', async () => {
    mockSave.mockRejectedValueOnce(new Error('encode'));
    await expect(uploadImage('PRODUCT_IMAGE', image, presignOk())).rejects.toThrow('encode');
    expect(revoked()).toEqual([RENDERED]);
  });
});

// 반증: 네이티브는 지금처럼 expo-file-system File이 크기와 PUT을 맡고 fetch에 닿지 않는다(MSW가 막는다)
describe('네이티브 업로드 파일', () => {
  it('expo-file-system File을 그대로 쓴다', async () => {
    mockFileSizes.set('file:///cache/shrunk.jpg', 42);
    const file = native.createUploadFile('file:///cache/shrunk.jpg');
    expect(file).toBeInstanceOf(File);
    expect(file.size).toBe(42);
    await file.upload(PUT_URL, { httpMethod: 'PUT' });
    expect(mockUploads).toEqual([
      { uri: 'file:///cache/shrunk.jpg', url: PUT_URL, options: { httpMethod: 'PUT' } },
    ]);
  });

  it('렌더 결과는 따로 놓지 않는다', () => {
    const revoke = jest.spyOn(URL, 'revokeObjectURL');
    native.releaseRendered({ uri: RENDERED } as never);
    expect(revoke).not.toHaveBeenCalled();
    revoke.mockRestore();
  });
});
