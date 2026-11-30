const fs = require('fs');
const path = require('path');

const DEFAULT_OUT_DIR = path.join(__dirname, '..', '..', 'public', 'data');

/**
 * 마인드맵 JSON을 저장한다. 소스가 모두 실패해 결과가 비면 멀쩡한 이전 데이터를 빈 배열로
 * 덮어쓰지 않는다. 파일 시각이 갱신되지 않으므로 watchdog이 누락으로 잡아낸다.
 */
function writeMindmap(fileName, items, label, outDir = DEFAULT_OUT_DIR) {
  if (!Array.isArray(items) || items.length === 0) {
    console.warn(`${label} 키워드 0개 — 기존 ${fileName}을 유지합니다.`);
    return false;
  }
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(items, null, 2), 'utf8');
  console.log(`${label} 완료: ${items.length}개 키워드 저장`);
  return true;
}

module.exports = { writeMindmap };
