# 브라우저 보안 헤더. 지시어 1개 = 1줄을 유지한다: 따옴표 안에서 줄이 바뀌면 nginx는 값에 개행을 넣어 보내고 cloudflared가 'malformed MIME header'로 502를 낸다.
# script-src 'self': export의 index.html에는 인라인 스크립트가 없다. 번들의 eval 탐지(new Function)는 try/catch라 막혀도 동작한다.
# style-src 'unsafe-inline': react-native-web이 런타임에 style 요소를 넣고 웹 폰트(@font-face)도 style 요소로 넣는다.
# connect-src: API·구독(wss) + S3 presigned PUT. blob:·data:는 웹 업로드가 고른 사진 URI를 fetch로 읽기 때문. img-src https:는 S3 공개 URL.
# geolocation=(self): 매장 주소의 지역을 현재 위치로 찾는다.
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(self)" always;
add_header X-Robots-Tag "noindex, nofollow" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' blob: data: https://api.caquick.com wss://api.caquick.com https://*.amazonaws.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
