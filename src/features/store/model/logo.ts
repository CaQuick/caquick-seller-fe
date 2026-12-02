import { Platform } from 'react-native';

import {
  type CropRect,
  launchLibrary,
  type PickedImage,
  type UploadDeps,
  uploadImage,
} from '@/shared/lib/upload';

import { presignStoreImage } from '../api/my-store';

/** 짧은 변 기준 가운데 정사각형 영역 */
export function centerSquare({ width, height }: { width: number; height: number }): CropRect {
  const side = Math.min(width, height);
  return {
    originX: Math.floor((width - side) / 2),
    originY: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}

/** 정사각 크롭으로 한 장. 취소면 null */
export async function pickLogo(): Promise<PickedImage | null> {
  const result = await launchLibrary({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
}

/** 축소 → STORE_IMAGE presign → PUT → publicUrl. 저장은 기본 정보 저장 때 같이 한다 */
export function uploadLogo(image: PickedImage, deps?: UploadDeps): Promise<string> {
  // 웹 선택기에는 자르기 화면이 없어 축소하면서 가운데를 자른다(업로드 중 표시 안에서 돈다)
  const crop = Platform.OS === 'web' ? centerSquare(image) : undefined;
  return uploadImage('STORE_IMAGE', image, presignStoreImage, deps, crop);
}
