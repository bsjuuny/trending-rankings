/**
 * collect-stocks-mindmap.js
 * 네이버 증권 인기검색어 + 뉴스 헤드라인에서 주식 키워드 추출
 * → public/data/mindmap_stocks.json 저장
 */

const cheerio = require('cheerio');
const KoreanNLP = require('./utils/korean-nlp');
const { writeMindmap } = require('./utils/write-mindmap');
const { fetchNaverMainNewsTitles } = require('./utils/naver-news');
const { rankStockKeywords } = require('./utils/stock-keywords');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const STOPWORDS = new Set([
  '관련', '이후', '주가', '시장', '투자', '매수', '매도', '상승', '하락',
  '전망', '분석', '결과', '발표', '예상', '오늘', '내일', '최근', '국내',
  '해외', '글로벌', '코스피', '코스닥', '증권', '주식', '펀드', 'ETF',
  '금리', '환율', '달러', '유가', '금', '원자재', '채권', '경제',
  '레버리지', '인버스', 'KODEX', 'TIGER', 'ACE', 'KBSTAR', 'SOL', '선물', 'ETN', '2X',
  '주목', '강세', '약세', '돌파', '안정', '속도', '사태', '징계', '해제', '동향', '전략',
  '최고', '최저', '역대', '사상', '최대', '최소', '실적', '발표', '기간', '시간', '이번'
]);

/**
 * 네이버 금융이 Next.js 기반으로 전면 리뉴얼되면서(2026-09 이전 어느 시점) sise_quant.naver 같은
 * 구버전 페이지는 정적 HTML에 데이터가 없어졌다(클라이언트 사이드 렌더링) — .type_2 td a 셀렉터가
 * 항상 0건을 반환해 이 소스만 죽어있던 게 아니라, 한경 뉴스(가중치 1)만 남아 필터(v<2) 문턱을
 * 못 넘어서 전체 결과가 0개로 나왔다 (2026-09-11 사용자 리포트로 확인). 모바일 웹이 쓰는 실제
 * JSON API(m.stock.naver.com)를 읽는다. 인기검색어는 searchTop, 대형주 기본 목록은 marketValue.
 */
async function fetchNaverStockNames(listType) {
  const names = [];
  for (const market of ['KOSPI', 'KOSDAQ']) {
    const res = await fetch(
      `https://m.stock.naver.com/api/stocks/${listType}/${market}?page=1&pageSize=20`,
      { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status} (${market})`);
    const data = await res.json();
    for (const stock of data.stocks ?? []) {
      if (stock.stockName && stock.stockEndType === 'stock') names.push(stock.stockName);
    }
  }
  return names;
}

async function getNaverStockSearchRanking() {
  try {
    const keywords = (await fetchNaverStockNames('searchTop')).filter((name) => !STOPWORDS.has(name));
    console.log(`[stocks] 네이버 인기검색어: ${keywords.length}개`);
    return keywords;
  } catch (e) {
    console.warn(`[stocks] 네이버 인기검색어 실패: ${e.message}`);
    return [];
  }
}

async function getNaverStockRanking() {
  try {
    const keywords = await fetchNaverStockNames('marketValue');
    console.log(`[stocks] 시가총액 상위: ${keywords.length}개`);
    return keywords;
  } catch (e) {
    console.warn(`[stocks] 시가총액 상위 실패: ${e.message}`);
    return [];
  }
}

async function getNaverFinanceNews() {
  try {
    const headlines = await fetchNaverMainNewsTitles(USER_AGENT);
    console.log(`[stocks] 네이버 뉴스: ${headlines.length}건`);
    return headlines;
  } catch (e) {
    console.warn(`[stocks] 네이버 뉴스 실패: ${e.message}`);
    return [];
  }
}

async function getHankyungFinanceNews() {
  try {
    const res = await fetch('https://www.hankyung.com/economy', {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);
    const headlines = [];
    $('h3.news-tit a, .tit a, h2 a, .txt_wrap a').each((_i, el) => {
      const text = $(el).text().trim();
      if (text.length >= 5 && text.length <= 80 && /[가-힣]/.test(text)) headlines.push(text);
    });
    console.log(`[stocks] 한국경제 뉴스: ${headlines.length}건`);
    return headlines;
  } catch (e) {
    console.warn(`[stocks] 한국경제 뉴스 실패: ${e.message}`);
    return [];
  }
}

async function main() {
  console.log('[collect-stocks-mindmap] 시작...');
  const [searchRanking, naverNews, marketCapRanking, hankyungNews] = await Promise.all([
    getNaverStockSearchRanking(),
    getNaverFinanceNews(),
    getNaverStockRanking(),
    getHankyungFinanceNews(),
  ]);

  // 종목명을 이번 분석의 사전으로 넘겨 뉴스 속 SK스퀘어 같은 이름이 쪼개지지 않고 종목 점수에 합쳐지게 한다.
  const newsScores = KoreanNLP.getTrendScores([...naverNews, ...hankyungNews], {
    source: 'stock',
    dictionary: [...searchRanking, ...marketCapRanking],
  });

  const sorted = rankStockKeywords({
    marketCapRanking,
    searchRanking,
    newsScores,
    stopwords: STOPWORDS,
  });

  writeMindmap('mindmap_stocks.json', sorted, '[collect-stocks-mindmap]');
}

main().catch(e => {
  console.error('[collect-stocks-mindmap] 오류:', e.message);
  process.exit(1);
});
