const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
// 웹 폰트(pretendard 패키지의 woff2)를 자산으로 번들한다
config.resolver.assetExts.push('woff2');

// inlineRem 16: tailwind 간격(p-5 = 1.25rem)이 토큰의 px(20)와 맞게
module.exports = withNativeWind(config, {
  input: './global.css',
  inlineRem: 16,
});
