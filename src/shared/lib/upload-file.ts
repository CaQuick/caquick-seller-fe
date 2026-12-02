import { File } from 'expo-file-system';
import { type ImageRef } from 'expo-image-manipulator';

import { type UploadFile } from './upload';

/** 네이티브는 expo-file-system File이 크기와 PUT을 맡는다. 웹은 upload-file.web.ts */
export const createUploadFile = (uri: string): UploadFile => new File(uri);

export function releaseRendered(_rendered: ImageRef) {
  // 네이티브 렌더 결과는 따로 놓을 URL이 없다. 웹은 upload-file.web.ts
}
