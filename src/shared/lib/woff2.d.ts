// 폰트 import는 웹(web-fonts.web.ts)에서만 한다 — 웹 Metro는 자산을 URL 문자열로 바꾼다
declare module '*.woff2' {
  const url: string;
  export default url;
}
