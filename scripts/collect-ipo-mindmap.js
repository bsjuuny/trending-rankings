
const cheerio = require('cheerio');
const KoreanNLP = require('./utils/korean-nlp');
const { writeMindmap } = require('./utils/write-mindmap');
const { decodeKoreanHtml } = require('./utils/decode-html');
const { fetchNaverMainNewsTitles } = require('./utils/naver-news');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 38커뮤니케이션 공모청약 일정. 링크 글자가 회사명이다 ("범한메카텍(구.두산메카텍)" 꼴).
// 2026-11-30 확인: 옛 주소 38.co.kr/html/board/board.htm?code=ipo 는 404,
// 38.co.kr/html/fund/index.htm 은 목록을 JS로 그려 HTML에 회사가 없다 → ipo38.co.kr 공모청약 일정(key=6)으로 옮겼다.
// https 는 38 서버 DH 키가 작아 Node fetch 가 거절하므로 http 로 받는다.
async function get38IPOSchedule() {
  const url = 'http://www.ipo38.co.kr/ipo/index.htm?key=6';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      console.warn(`[ipo] 38커뮤니케이션 공모청약 일정: HTTP ${res.status}`);
      return [];
    }
    const html = decodeKoreanHtml(await res.arrayBuffer());
    const $ = cheerio.load(html);
    const names = [];
    $('a[href*="o=v"][href*="no="]').each((_i, el) => {
      const name = cleanCompanyName($(el).text());
      if (name.length >= 2) names.push(name);
    });
    const unique = [...new Set(names)];
    console.log(`[ipo] 38커뮤니케이션 공모청약 일정: ${unique.length}곳`);
    return unique;
  } catch (e) {
    console.warn('[ipo] 38커뮤니케이션 공모청약 일정 실패:', e.message);
    return [];
  }
}

const cleanCompanyName = (name) => String(name || '').replace(/^주식회사\s*|\s*주식회사$|\(.*?\)/g, '').trim();

// 네이버 증권 공모주 캘린더. 옛 finance.naver.com/ipo/IPOList.naver 는 404 라 2026-11-30 이쪽으로 옮겼다.
// Next.js 페이지라 HTML 안 __NEXT_DATA__ JSON 에 목록이 들어 있다.
// scheduleNames: 청약 예정·청약 중 회사(점수에 넣음), news: 공모주 뉴스 제목,
// otherNames: 최근 상장·상장 추진 회사(사전 전용 — 이름이 쪼개지지 않게만 하고 점수는 주지 않는다).

async function getNaverIPOCalendar() {
  const empty = { scheduleNames: [], news: [], otherNames: [] };
  try {
    const res = await fetch('https://ustock.naver.com/service/ipo?schedule=toBeIPOList', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(`[ipo] 네이버 공모주 캘린더: HTTP ${res.status}`);
      return empty;
    }
    const html = await res.text();
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) {
      console.warn('[ipo] 네이버 공모주 캘린더: __NEXT_DATA__ 없음 (페이지 구조 변경)');
      return empty;
    }
    const pp = JSON.parse(m[1])?.props?.pageProps || {};
    const upcoming = (pp.dehydratedState?.queries || [])
      .map((q) => q?.state?.data)
      .find((d) => d && (Array.isArray(d.toBeIPOList) || Array.isArray(d.beingIPOList))) || {};
    const names = (list) => (Array.isArray(list) ? list : [])
      .map((x) => cleanCompanyName(x?.stockName || x?.name))
      .filter((n) => n.length >= 2);

    const scheduleNames = [...new Set([...names(upcoming.beingIPOList), ...names(upcoming.toBeIPOList)])];
    const news = (Array.isArray(pp.ipoNews) ? pp.ipoNews : []).map((n) => String(n?.title || '').trim()).filter(Boolean);
    const otherNames = [...new Set([...names(pp.newlyListedStocks), ...names(pp.readyToIpoStocks?.readyToIpoStocks)])];
    console.log(`[ipo] 네이버 공모주 캘린더: 청약 ${scheduleNames.length}곳, 뉴스 ${news.length}건, 상장·추진 ${otherNames.length}곳`);
    return { scheduleNames, news, otherNames };
  } catch (e) {
    console.warn('[ipo] 네이버 공모주 캘린더 실패:', e.message);
    return empty;
  }
}

async function getNaverIPONews() {
  try {
    const titles = await fetchNaverMainNewsTitles(USER_AGENT);
    const headlines = titles.filter((text) => /IPO|공모|청약|상장/.test(text));
    console.log(`[ipo] 네이버 뉴스: ${headlines.length}건`);
    return headlines;
  } catch (e) {
    console.warn('[ipo] 네이버 뉴스 실패:', e.message);
    return [];
  }
}

async function getHankyungIPONews() {
  try {
    const res = await fetch('https://www.hankyung.com/tag/공모주', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const headlines = [];
    $('h2 a').each((_i, el) => {
      const text = $(el).text().trim();
      if (text.length >= 4 && text.length <= 50 && /[가-힣]/.test(text)) headlines.push(text);
    });
    console.log(`[ipo] 한국경제 공모주: ${headlines.length}개`);
    return headlines;
  } catch (e) {
    console.warn('[ipo] 한국경제 실패:', e.message);
    return [];
  }
}

async function getDaumIPONews() {
  try {
    const res = await fetch('https://search.daum.net/search?w=news&q=공모주&DA=PGD&spacing=0', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    // 2026-11-30 확인: 뉴스 제목은 <strong> 이 아니라 a.tit_main 에 있다.
    const headlines = [];
    $('.tit_main').each((_i, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length >= 6 && text.length <= 80) headlines.push(text);
    });
    console.log(`[ipo] 다음뉴스 공모주: ${headlines.length}개`);
    return headlines;
  } catch (e) {
    console.warn('[ipo] 다음뉴스 실패:', e.message);
    return [];
  }
}

async function main() {
  console.log('[collect-ipo-mindmap] 시작...');
  const [schedule38, newsNaver, hankyung, daumNews, naverCalendar] = await Promise.all([
    get38IPOSchedule(),
    getNaverIPONews(),
    getHankyungIPONews(),
    getDaumIPONews(),
    getNaverIPOCalendar(),
  ]);

  const allHeadlines = [
    ...schedule38, ...newsNaver, ...hankyung, ...daumNews,
    ...naverCalendar.scheduleNames, ...naverCalendar.news,
  ];
  console.log(`[ipo] 제목 합계: ${allHeadlines.length}개 (38 ${schedule38.length}, 네이버 ${newsNaver.length}, 한경 ${hankyung.length}, 다음 ${daumNews.length}, 네이버 캘린더 ${naverCalendar.scheduleNames.length + naverCalendar.news.length})`);
  // 38 공모청약 일정과 네이버 캘린더의 회사명을 사전으로 넘겨 영광와이케이엠씨, 인터엑스 같은
  // 신규 상장사가 영광, 인터로 쪼개지지 않게 한다.
  const companyNames = [...new Set([
    ...schedule38,
    ...naverCalendar.scheduleNames,
    ...naverCalendar.otherNames,
  ].filter((n) => n && /^[가-힣A-Za-z0-9&]{2,15}$/.test(n)))];
  const freqMap = KoreanNLP.getTrendScores(allHeadlines, { source: 'ipo', dictionary: companyNames });

  const STOPWORDS = new Set([
    '오늘', '내일', '진행', '확인', '정보', '관련', '내역', '결과', '발표', '안내',
    '방법', '이후', '검색', '순위', '전망', '분석', '기대', '급등', '하락', '예상',
    '최근', '추가', '신규', '모습', '상승', '하락', '일정', '청약', '공모', '공모청약', '상장',
    'IPO', '열풍', '종목', '분석', '기준', '첫날', '돌파', '마감', '시작',
    '수요예측', '수요', '예측', '일반', '확정', '기관', '산업', '자금', '수익', '경쟁', '주관사', '신고서',
    '성적표', '희비', '외면', '펀드', '단타', '연말', '플랫폼', '제휴', '예수금',
    '내년', '주가', '착수'
  ]);

  const sorted = Object.entries(freqMap)
    .filter(([text, v]) => {
      if (text.length < 2) return false;
      if (STOPWORDS.has(text)) return false;
      return v >= 2;
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([text, value]) => ({ text, value }));

  writeMindmap('mindmap_ipo.json', sorted, '[collect-ipo-mindmap]');
}

main().catch(e => {
  console.error('[collect-ipo-mindmap] 오류:', e.message);
  process.exit(1);
});
