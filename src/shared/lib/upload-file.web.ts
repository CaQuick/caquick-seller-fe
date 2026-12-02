import { type UploadFile } from './upload';

/** 웹의 expo-file-system File은 스텁이다. 축소 결과(blob: URL)를 Blob으로 읽어 fetch로 올린다 */
export async function createUploadFile(uri: string): Promise<UploadFile> {
  const blob = await (await fetch(uri)).blob();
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
