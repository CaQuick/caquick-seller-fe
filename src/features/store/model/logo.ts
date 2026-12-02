import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Platform } from 'react-native';

import { type PickedImage, type UploadDeps, uploadImage } from '@/shared/lib/upload';

import { presignStoreImage } from '../api/my-store';

/** 짧은 변 기준 가운데 정사각형 영역 */
export function centerSquare({ width, height }: { width: number; height: number }) {
  const side = Math.min(width, height);
  return {
    originX: Math.floor((width - side) / 2),
    originY: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}

async function cropCenterSquare(image: PickedImage): Promise<PickedImage> {
  const context = ImageManipulator.manipulate(image.uri).crop(centerSquare(image));
  const rendered = await context.renderAsync();
  // 무손실로 두고 JPEG 압축은 업로드 축소에서 한 번만 한다
  const { uri, width, height } = await rendered.saveAsync({ format: SaveFormat.PNG });
  return { uri, width, height };
}

/** 정사각 크롭으로 한 장. 취소면 null */
export async function pickLogo(): Promise<PickedImage | null> {
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const image = { uri: asset.uri, width: asset.width, height: asset.height };
  // 웹 선택기에는 자르기 화면이 없어 가운데를 잘라 미리보기·업로드에 같이 쓴다
  return Platform.OS === 'web' ? cropCenterSquare(image) : image;
}

/** 축소 → STORE_IMAGE presign → PUT → publicUrl. 저장은 기본 정보 저장 때 같이 한다 */
export function uploadLogo(image: PickedImage, deps?: UploadDeps): Promise<string> {
  return uploadImage('STORE_IMAGE', image, presignStoreImage, deps);
}
