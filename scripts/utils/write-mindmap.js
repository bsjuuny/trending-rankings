const fs = require('fs');
const path = require('path');
const { isBlocked, loadBlocklist } = require('./blocklist');

const DEFAULT_OUT_DIR = path.join(__dirname, '..', '..', 'public', 'data');

/**
 * 마인드맵 JSON을 저장한다. 소스가 모두 실패해 결과가 비면 멀쩡한 이전 데이터를 빈 배열로
 * 덮어쓰지 않는다. 파일 시각이 갱신되지 않으므로 watchdog이 누락으로 잡아낸다.
 */
function writeMindmap(fileName, items, label, outDir = DEFAULT_OUT_DIR) {
  if (!Array.isArray(items) || items.length === 0) {
    console.warn(`${label} 키워드 0개 — 기존 ${fileName}을 유지합니다.`);
    removeBlocked(path.join(outDir, fileName));
    return false;
  }
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const terms = loadBlocklist();
  const visible = items.filter((item) => !isBlocked(item.text, terms));
  fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(visible, null, 2), 'utf8');
  console.log(`${label} 완료: ${visible.length}개 키워드 저장`);
  return true;
}

/** 남겨 둔 이전 파일에서도 목록의 낱말은 뺀다. 파일 시각은 watchdog 의 누락 판단에 쓰이므로 그대로 둔다. */
function removeBlocked(file) {
  const terms = loadBlocklist();
  if (terms.length === 0 || !fs.existsSync(file)) return;
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  const visible = items.filter((item) => !isBlocked(item.text, terms));
  if (visible.length === items.length) return;
  const { atime, mtime } = fs.statSync(file);
  fs.writeFileSync(file, JSON.stringify(visible, null, 2), 'utf8');
  fs.utimesSync(file, atime, mtime);
}

module.exports = { writeMindmap };
