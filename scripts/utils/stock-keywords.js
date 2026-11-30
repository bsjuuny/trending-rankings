const ETF_LATIN_KEYWORDS = ['KODEX', 'TIGER', 'SOL', 'KBSTAR', 'ETN', 'ETF', '2X', 'ACE', 'KOSEF'];
const ETF_KOREAN_KEYWORDS = ['인버스', '레버리지', '선물'];
// 영문은 단어 경계로 본다. 부분 일치로 하면 SPACEX(ACE), SOLUTION(SOL)까지 걸러진다.
const ETF_LATIN_PATTERN = new RegExp(`(?<![A-Za-z0-9])(?:${ETF_LATIN_KEYWORDS.join('|')})(?![A-Za-z0-9])`);
const NEWS_ONLY_MIN_SCORE = 3;
const SEARCH_RANK_SCORE = 3;
const MARKET_CAP_SCORE = 1;

function isEtfKeyword(text) {
  return ETF_LATIN_PATTERN.test(text) || ETF_KOREAN_KEYWORDS.some((keyword) => text.includes(keyword));
}

/**
 * 랭킹 종목과 뉴스 점수를 합쳐 마인드맵 항목을 만든다.
 * 인기검색어가 실제 관심 신호이고 시가총액 순위는 늘 같으므로 인기검색어를 더 높게 본다.
 * 텔레그램 "화제 종목"이 상위 10개를 그대로 쓰므로 실제 종목을 뉴스 일반어보다 앞에 둔다.
 */
function rankStockKeywords({ marketCapRanking, searchRanking, newsScores, stopwords, limit = 50 }) {
  const freq = Object.create(null);
  marketCapRanking.forEach((k) => { freq[k] = (freq[k] || 0) + MARKET_CAP_SCORE; });
  searchRanking.forEach((k) => { freq[k] = (freq[k] || 0) + SEARCH_RANK_SCORE; });
  for (const [k, score] of Object.entries(newsScores)) {
    freq[k] = (freq[k] || 0) + score;
  }
  const ranked = new Set([...marketCapRanking, ...searchRanking]);

  return Object.entries(freq)
    .filter(([text, v]) => {
      // 랭킹에 없는 뉴스 단어는 제목 하나의 첫 단어(2점대)로 통과하지 못하게 한다.
      if (!ranked.has(text) && (v < NEWS_ONLY_MIN_SCORE || stopwords.has(text))) return false;
      if (isEtfKeyword(text)) return false;
      if (/TOP\d+/i.test(text)) return false;
      return true;
    })
    .sort((a, b) => ranked.has(b[0]) - ranked.has(a[0]) || b[1] - a[1])
    .slice(0, limit)
    .map(([text, value]) => ({ text, value: Math.round(value * 10) / 10 }));
}

module.exports = { rankStockKeywords, isEtfKeyword };
