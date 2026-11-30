const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const nlp = require('../scripts/utils/korean-nlp');
const { decodeKoreanHtml } = require('../scripts/utils/decode-html');
const { rankStockKeywords, isEtfKeyword } = require('../scripts/utils/stock-keywords');
const { writeMindmap } = require('../scripts/utils/write-mindmap');

const kiwiAvailable = spawnSync(process.env.KOREAN_NLP_PYTHON || 'python', ['-c', 'import kiwipiepy'], {
  windowsHide: true,
}).status === 0;
const kiwiOnly = { skip: kiwiAvailable ? false : 'kiwipiepy 미설치' };

function kiwiKeys(text) {
  return Object.keys(nlp.getTrendScores([text]));
}

function withFakeKiwi(documents, run) {
  const original = nlp.analyzeWithKiwi;
  nlp.analyzeWithKiwi = () => documents;
  try {
    return run();
  } finally {
    nlp.analyzeWithKiwi = original;
  }
}

test('Kiwi 명사의 끝 글자를 조사로 자르지 않는다', kiwiOnly, () => {
  const keys = kiwiKeys('고양이 어린이 민주주의 전문가 디스플레이 유니클로 한반도');
  for (const word of ['고양이', '어린이', '민주주의', '전문가', '디스플레이', '유니클로', '한반도']) {
    assert.ok(keys.includes(word), `${word} 누락: ${keys}`);
  }
});

test('두 글자 명사와 짧은 영문 키워드를 지우지 않는다', kiwiOnly, () => {
  const keys = kiwiKeys('주가 물가 유가 국가 종이 5G 3D 프린터 AI 기술');
  for (const word of ['주가', '물가', '유가', '국가', '종이', '5G', 'AI']) {
    assert.ok(keys.includes(word), `${word} 누락: ${keys}`);
  }
});

test('숫자와 영문이 붙은 복합어를 하나로 유지한다', kiwiOnly, () => {
  const keys = kiwiKeys('아이폰17 갤럭시S26 RTX5090을 2차전지 3D프린터 GPT-5 C++ 9800X3D가 코로나19');
  for (const word of ['아이폰17', '갤럭시S26', 'RTX5090', '2차전지', '3D프린터', 'GPT-5', 'C++', '9800X3D', '코로나19']) {
    assert.ok(keys.includes(word), `${word} 누락: ${keys}`);
  }
});

test('복합어 뒤에 붙은 일반 명사는 분리해 필터를 우회하지 못한다', kiwiOnly, () => {
  assert.deepEqual(kiwiKeys('아이폰17출시').sort(), ['아이폰17']);
  assert.ok(kiwiKeys('2차전지관련주').includes('2차전지'));
  assert.ok(!kiwiKeys('2차전지관련주').includes('2차전지관련주'));
  assert.ok(!kiwiKeys('1분기실적').some((word) => /분기/.test(word)));
  assert.ok(!kiwiKeys('7시간동안').some((word) => /\d/.test(word)));
  assert.deepEqual(kiwiKeys('RTX5090출시'), ['RTX5090']);
  assert.deepEqual(kiwiKeys('GPT-5출시'), ['GPT-5']);
  assert.deepEqual(kiwiKeys('R&D투자'), ['R&D']);
  assert.ok(kiwiKeys('SK스퀘어 인기').includes('SK스퀘어'));
});

test('버전 숫자가 붙은 C++를 유지한다', kiwiOnly, () => {
  const keys = kiwiKeys('C++17개발자 인기');
  assert.ok(keys.includes('C++17') && keys.includes('개발자'), `${keys}`);
});

test('C++와 C#은 조사나 한글이 붙어도 살아남는다', kiwiOnly, () => {
  assert.ok(kiwiKeys('C++은 인기').includes('C++'));
  assert.ok(kiwiKeys('C#은 인기').includes('C#'));
  const keys = kiwiKeys('C++개발자 인기');
  assert.ok(keys.includes('C++') && keys.includes('개발자'), `${keys}`);
});

test('불용어는 사전보다 우선한다', () => {
  assert.equal(nlp.isNoise('네이버'), true);
  assert.equal(nlp.isNoise('삼성전자'), false);
});

test('날짜·수치·단위는 키워드가 아니다', kiwiOnly, () => {
  const keys = kiwiKeys('금융 10-31 2.5% 7시간 3분기 20대 500g 128GB');
  assert.deepEqual(keys, ['금융']);
});

test('말머리와 URL은 두 경로 모두 제거한다', kiwiOnly, () => {
  const text = '[광고] 스압 https://example.com/AB12CD 게시물';
  for (const keys of [kiwiKeys(text), Object.keys(nlp.getTrendScores([text], { useKiwi: false }))]) {
    assert.ok(!keys.includes('광고'), `${keys}`);
    assert.ok(!keys.includes('AB12CD'), `${keys}`);
  }
});

test('영문 대소문자와 사전 표기를 하나로 합친다', () => {
  const scores = withFakeKiwi(
    [['iPhone'], ['iphone'], ['iPhone'], ['IPHONE']],
    () => nlp.getTrendScores(['가', '나', '다', '라']),
  );
  assert.deepEqual(Object.keys(scores), ['iPhone']);
  assert.equal(nlp.normalizeText('sk하이닉스 ai반도체 ai'), 'SK하이닉스 AI반도체 AI');
});

test('별칭은 영문 단어 안쪽을 건드리지 않는다', () => {
  assert.equal(nlp.normalizeText('스페이스 xbox 신작'), '스페이스 xbox 신작');
  assert.equal(nlp.normalizeText('스페이스 x 상장'), '스페이스X 상장');
});

test('한 제목 안의 반복은 한 번만 센다', () => {
  const once = withFakeKiwi([['반복어']], () => nlp.getTrendScores(['가']));
  const thrice = withFakeKiwi([['반복어', '반복어', '반복어']], () => nlp.getTrendScores(['가']));
  assert.deepEqual({ ...thrice }, { ...once });
});

test('많이 언급된 키워드는 삭제하지 않고 감점한다', () => {
  const documents = [...Array(10).fill(['하이브']), ...Array(15).fill(['다른말'])];
  const scores = withFakeKiwi(documents, () => nlp.getTrendScores(documents.map(() => '가')));
  assert.ok(scores['하이브'] > 0);
  const uncapped = 10 * 1.25 * 1.35;
  assert.ok(scores['하이브'] < uncapped);
});

test('사전 단어는 흔해도 감점하지 않는다', () => {
  const documents = Array(20).fill(['삼성전자']);
  const scores = withFakeKiwi(documents, () => nlp.getTrendScores(documents.map(() => '가')));
  assert.equal(scores['삼성전자'], Math.round(20 * 1.25 * 1.35 * 1.08 * 1.35 * 10) / 10);
});

test('UTF-8과 EUC-KR 응답을 모두 제목으로 읽고 깨진 토큰을 버린다', () => {
  assert.equal(decodeKoreanHtml(Buffer.from('오늘의 유머', 'utf8')), '오늘의 유머');
  assert.equal(decodeKoreanHtml(Buffer.from([0xc7, 0xd1, 0xb1, 0xdb])), '한글');
  assert.equal(nlp.isNoise('댁\u009c'), true);
});

test('Object 내장 이름도 정상 집계한다', () => {
  const scores = withFakeKiwi([['constructor']], () => nlp.getTrendScores(['가']));
  assert.equal(scores.constructor, 1.4);
});

test('Kiwi 출력 형식을 검증한다', () => {
  assert.equal(nlp.isValidKiwiOutput([['가'], []], 2), true);
  assert.equal(nlp.isValidKiwiOutput([['가']], 2), false);
  assert.equal(nlp.isValidKiwiOutput([null, []], 2), false);
  assert.equal(nlp.isValidKiwiOutput('oops', 0), false);
  assert.equal(nlp.isValidKiwiOutput([[1]], 1), false);
});

for (const [name, fakeResult] of [
  ['형식이 틀린 출력', { status: 0, stdout: '{"documents":"oops"}', stderr: '' }],
  ['문서 수가 모자란 출력', { status: 0, stdout: '{"documents":[]}', stderr: '' }],
  ['JSON이 아닌 출력', { status: 0, stdout: 'not json', stderr: '' }],
  ['타임아웃', { status: null, stdout: '', stderr: '', error: new Error('spawnSync python ETIMEDOUT') }],
]) {
  test(`Kiwi ${name}은 경고 후 규칙 토크나이저로 넘어간다`, () => {
    const childProcess = require('node:child_process');
    const modulePath = require.resolve('../scripts/utils/korean-nlp');
    const originalSpawn = childProcess.spawnSync;
    const originalCache = require.cache[modulePath];
    const originalWarn = console.warn;
    const warnings = [];
    const calls = [];
    childProcess.spawnSync = (...args) => {
      calls.push(args);
      return fakeResult;
    };
    console.warn = (message) => warnings.push(message);
    delete require.cache[modulePath];
    try {
      const fresh = require(modulePath);
      const scores = fresh.getTrendScores(['삼성전자가 반도체를 샀다', '문서 둘']);
      assert.ok(scores['삼성전자'] > 0);
      assert.equal(warnings.length, 1);
      assert.equal(calls[0][2].timeout, 60000);
    } finally {
      childProcess.spawnSync = originalSpawn;
      console.warn = originalWarn;
      require.cache[modulePath] = originalCache;
    }
  });
}

test('주식 키워드는 랭킹 종목을 앞에 두고 뉴스 점수를 더한다', () => {
  const items = rankStockKeywords({
    marketCapRanking: ['삼성전자', 'SK하이닉스', 'KODEX 200'],
    searchRanking: ['카카오', '삼성전자'],
    newsScores: { SK하이닉스: 5, 연말: 10.5, 한단어: 2.2, 주목: 9 },
    stopwords: new Set(['주목']),
  });
  assert.deepEqual(items, [
    { text: 'SK하이닉스', value: 6 },
    { text: '삼성전자', value: 4 },
    { text: '카카오', value: 3 },
    { text: '연말', value: 10.5 },
  ]);
});

test('ETF 필터는 영문 단어 안쪽을 오탐하지 않는다', () => {
  for (const name of ['KODEX 200', 'TIGER 미국S&P500', 'SOL 조선TOP3', 'ACE 반도체', '삼성 인버스 2X', '금 선물']) {
    assert.equal(isEtfKeyword(name), true, name);
  }
  for (const name of ['SPACEX', '스페이스X', 'SOLUTION', 'FACEBOOK', '삼성전자']) {
    assert.equal(isEtfKeyword(name), false, name);
  }
});

test('수집 때 넘긴 회사명은 쪼개지지 않고 사전 가중치를 받는다', kiwiOnly, () => {
  const plain = Object.keys(nlp.getTrendScores(['인터엑스 흥행']));
  assert.ok(!plain.includes('인터엑스'), `${plain}`);
  const scores = nlp.getTrendScores(['인터엑스 흥행'], { dictionary: ['인터엑스', 'JYP Ent.'] });
  assert.equal(scores['인터엑스'], Math.round(1.25 * 1.35 * 1.08 * 10) / 10);
});

test('공백과 점이 있는 종목명을 하나로 집계한다', kiwiOnly, () => {
  const scores = nlp.getTrendScores(['JYP Ent. 호재 개선', '호재 JYP Ent. 기대'], { dictionary: ['JYP Ent.'] });
  assert.ok(scores['JYP Ent.'] > 0, JSON.stringify(scores));
  assert.equal(scores.JYP, undefined);
  assert.equal(scores.Ent, undefined);
});

test('결과가 비면 기존 마인드맵을 덮어쓰지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindmap-'));
  const originalWarn = console.warn;
  const originalLog = console.log;
  console.warn = () => {};
  console.log = () => {};
  try {
    assert.equal(writeMindmap('a.json', [{ text: '삼성전자', value: 3 }], '[t]', dir), true);
    const saved = fs.readFileSync(path.join(dir, 'a.json'), 'utf8');
    assert.equal(writeMindmap('a.json', [], '[t]', dir), false);
    assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), saved);
  } finally {
    console.warn = originalWarn;
    console.log = originalLog;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('빈 입력은 Python을 띄우지 않는다', () => {
  const previous = process.env.KOREAN_NLP_PYTHON;
  process.env.KOREAN_NLP_PYTHON = 'python_does_not_exist';
  try {
    assert.deepEqual(nlp.analyzeWithKiwi([]), []);
  } finally {
    if (previous === undefined) delete process.env.KOREAN_NLP_PYTHON;
    else process.env.KOREAN_NLP_PYTHON = previous;
  }
});

test('Python이 없으면 경고 후 규칙 토크나이저로 넘어간다', () => {
  const previous = process.env.KOREAN_NLP_PYTHON;
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  process.env.KOREAN_NLP_PYTHON = 'python_does_not_exist';
  nlp._kiwiWarned = false;
  try {
    const scores = nlp.getTrendScores(['삼성전자가 반도체를 샀다']);
    assert.ok(scores['삼성전자'] > 0);
    assert.ok(scores['반도체'] > 0);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
    nlp._kiwiWarned = false;
    if (previous === undefined) delete process.env.KOREAN_NLP_PYTHON;
    else process.env.KOREAN_NLP_PYTHON = previous;
  }
});

test('규칙 토크나이저도 사전 단어와 AI를 살린다', () => {
  const scores = nlp.getTrendScores(['AI 반도체 삼성전자가 AI 기술'], { useKiwi: false });
  assert.ok(scores['AI반도체'] > 0);
  assert.ok(scores['삼성전자'] > 0);
  assert.ok(scores['AI'] > 0);
});
