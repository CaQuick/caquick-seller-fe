import { type ImageRef } from 'expo-image-manipulator';

import { type UploadFile } from './upload';

/** 웹의 expo-file-system File은 스텁이다. 축소 결과(blob: URL)를 Blob으로 읽어 fetch로 올린다 */
export async function createUploadFile(uri: string): Promise<UploadFile> {
  // 이 업로드만 쓰는 축소 결과라 읽고 나면(실패해도) 바로 놓는다
  const blob = await fetch(uri)
    .then((res) => res.blob())
    .finally(() => URL.revokeObjectURL(uri));
  return {
    size: blob.size,
    upload: async (url, options) => {
      const res = await fetch(url, {
        method: options?.httpMethod,
        headers: options?.headers,
        body: blob,
      });
      return { status: res.status };
    },
  };
}

/** 웹 renderAsync는 결과를 PNG blob: URL로도 만들어 두고 놓지 않는다 */
export function releaseRendered(rendered: ImageRef) {
  URL.revokeObjectURL((rendered as ImageRef & { uri: string }).uri);
}
