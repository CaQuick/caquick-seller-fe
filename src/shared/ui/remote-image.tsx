import { Image, type ImageProps } from 'expo-image';
import { cssInterop } from 'nativewind';
import { Platform } from 'react-native';

// 서드파티 컴포넌트라 className → style 변환을 등록해야 NativeWind가 닿는다
cssInterop(Image, { className: 'style' });

type Props = Omit<ImageProps, 'source' | 'contentFit' | 'cachePolicy' | 'transition'> & {
  uri: string;
  className?: string;
};

/**
 * 원격 이미지. S3 직접 URL이고 CDN이 없어 메모리·디스크 캐시로 그린다(D51).
 * 웹은 <img>를 마우스로 끌면 브라우저 기본 드래그가 포인터를 취소해 사진 정렬이 끊겨서 끈다
 */
export function RemoteImage({ uri, ...rest }: Props) {
  return (
    <Image
      {...rest}
      source={{ uri }}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={150}
      {...(Platform.OS === 'web' && { draggable: false })}
    />
  );
}
