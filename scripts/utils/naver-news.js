/**
 * 네이버 증권 주요 뉴스 제목. finance.naver.com/news/mainnews.naver 는 클라이언트 렌더링으로 바뀌어
 * 정적 HTML에 기사가 없으므로, 모바일 웹이 쓰는 JSON API를 읽는다.
 */
async function fetchNaverMainNewsTitles(userAgent, pageSize = 50) {
  const res = await fetch(`https://m.stock.naver.com/api/news/list?category=mainnews&pageSize=${pageSize}&page=1`, {
    headers: { 'User-Agent': userAgent },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const articles = await res.json();
  return (Array.isArray(articles) ? articles : [])
    .map((article) => String(article?.tit || '').trim())
    .filter(Boolean);
}

module.exports = { fetchNaverMainNewsTitles };
