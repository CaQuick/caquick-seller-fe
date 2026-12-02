// jest 변환기: 자산 import를 파일 이름 문자열로 — 웹 Metro가 주는 URL 대신, 어떤 파일을 물었는지 단언한다
const { basename } = require('node:path');

module.exports = {
  process: (_, filename) => ({ code: `module.exports = ${JSON.stringify(basename(filename))};` }),
};
