const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadBlocklist, isBlocked, dropBlockedLines } = require('../scripts/utils/blocklist');
const { writeMindmap } = require('../scripts/utils/write-mindmap');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-block-'));
const file = path.join(dir, 'blocklist.json');
fs.writeFileSync(file, JSON.stringify(['가상 인물']));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('목록이 없으면 아무것도 거르지 않고, 깨진 목록은 멈춘다', () => {
  assert.deepEqual(loadBlocklist(path.join(dir, 'none.json')), []);
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, '{');
  assert.throws(() => loadBlocklist(bad));
});

test('한 글자 항목이 있으면 조용히 버리지 않고 멈춘다', () => {
  const short = path.join(dir, 'short.json');
  fs.writeFileSync(short, JSON.stringify(['가상 인물', 'x']));
  assert.throws(() => loadBlocklist(short), /두 글자 미만 항목 1개/);
});

test('띄어쓰기와 무관하게 거른다', () => {
  const terms = loadBlocklist(file);
  assert.equal(terms.length, 1);
  assert.ok(isBlocked('가상인물 논란', terms));
  assert.ok(!isBlocked('x 다른 소식', terms));
  assert.equal(dropBlockedLines('1. 가상 인물\n2. 날씨', terms), '2. 날씨');
});

test('마인드맵 저장에서 목록의 낱말이 빠진다', () => {
  process.env.TRENDING_BLOCKLIST = file;
  try {
    writeMindmap('m.json', [{ text: '가상인물', value: 3 }, { text: '날씨', value: 2 }], '[t]', dir);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'm.json'), 'utf8')), [{ text: '날씨', value: 2 }]);
  } finally {
    delete process.env.TRENDING_BLOCKLIST;
  }
});

test('수집이 비어도 남겨 둔 이전 파일에서 목록의 낱말이 빠지고 파일 시각은 그대로다', () => {
  const old = path.join(dir, 'old.json');
  fs.writeFileSync(old, JSON.stringify([{ text: '가상인물', value: 3 }, { text: '날씨', value: 2 }]));
  const past = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(old, past, past);
  process.env.TRENDING_BLOCKLIST = file;
  try {
    assert.equal(writeMindmap('old.json', [], '[t]', dir), false);
    assert.deepEqual(JSON.parse(fs.readFileSync(old, 'utf8')), [{ text: '날씨', value: 2 }]);
    assert.equal(fs.statSync(old).mtime.getTime(), past.getTime());
  } finally {
    delete process.env.TRENDING_BLOCKLIST;
  }
});

test('요약 스크립트는 봇 토큰을 로그에 남기지 않는다', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'generate-summary.js'), 'utf8');
  assert.doesNotMatch(source, /Token\.substring/);
  const hideToken = new Function(`${source.match(/function hideToken[\s\S]*?\n}/)[0]}; return hideToken;`)();
  const fake = `${'1'.repeat(9)}:${'a'.repeat(35)}`;
  assert.ok(!hideToken(`Command failed: node n.mjs --token "${fake}"`).includes(fake));
});
