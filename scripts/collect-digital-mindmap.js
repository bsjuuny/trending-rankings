/**
 * collect-digital-mindmap.js
 * 뽐뿌 컴퓨터·디지털·가전 분류 핫딜 제목에서 디지털/가전 키워드 추출
 * → public/data/mindmap_digital.json 저장
 *
 * 퀘이사존은 2026-08부터 봇 차단(HTTP 403)으로 읽을 수 없어 뽐뿌로 바꿨다.
 * 뽐뿌 robots.txt는 /zboard/를 허용한다. 차단되면 우회하지 말고 다른 소스를 찾는다.
 */

const cheerio = require('cheerio');
const KoreanNLP = require('./utils/korean-nlp');
const { writeMindmap } = require('./utils/write-mindmap');
const { decodeKoreanHtml } = require('./utils/decode-html');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const PPOMPPU_CATEGORIES = [
    { id: 4, label: '컴퓨터' },
    { id: 5, label: '디지털' },
    { id: 9, label: '가전' },
];
const PAGES_PER_CATEGORY = 2;
const REQUEST_GAP_MS = 700;
// 분류와 상관없이 모든 목록 맨 위에 붙는 공지·광고
const PINNED_TITLE_PATTERN = /키워드 알림|공동구매|이용 규칙/;

async function main() {
    console.log('[collect-digital-mindmap] 시작...');
    const titles = new Set();

    for (const category of PPOMPPU_CATEGORIES) {
        for (let page = 1; page <= PAGES_PER_CATEGORY; page++) {
            try {
                const res = await fetch(`https://www.ppomppu.co.kr/zboard/zboard.php?id=ppomppu&category=${category.id}&page=${page}`, {
                    headers: { 'User-Agent': USER_AGENT },
                    signal: AbortSignal.timeout(10000)
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const $ = cheerio.load(decodeKoreanHtml(await res.arrayBuffer()));
                $('a.baseList-title').each((_i, el) => {
                    const text = $(el).text().trim().replace(/\s+/g, ' ');
                    if (text.length >= 2 && !PINNED_TITLE_PATTERN.test(text)) titles.add(text);
                });
            } catch (e) {
                console.log(`[digital] 뽐뿌 ${category.label} ${page}쪽 실패: ${e.message}`);
            }
            await new Promise((resolve) => setTimeout(resolve, REQUEST_GAP_MS));
        }
    }
    console.log(`[digital] 뽐뿌 제목: ${titles.size}건`);

    if (titles.size === 0) {
        console.log('[collect-digital-mindmap] 수집 결과 없음 — 기존 mindmap_digital.json을 유지합니다.');
        return;
    }

    const wordCounts = KoreanNLP.getTrendScores([...titles], { source: 'community' });

    // 특가 용어, 쇼핑몰 이름, 불필요한 단어 제거
    const excludeWords = [
        '무배', '할인', '특가', '배송', '무료', '체감가', '쿠폰', '적립', '네이버페이', '쇼핑라이브', '종합', '차트',
        '롯데리아', '농심', '세트', '지마켓', '옥션', '십일절', '빅스마일', '카드', '공식스토어', '스토어',
        '픽업', '유배', '다양', '다수', '결점', '정품', '무한', '블랙', '화이트', '플러스',
    ];

    const sorted = Object.entries(wordCounts)
        .filter(([k, v]) => {
            if (v < 2) return false;
            if (excludeWords.some(ew => k.includes(ew))) return false;
            return true;
        })
        .sort((a, b) => b[1] - a[1])
        .slice(0, 50)
        .map(([text, value]) => ({ text, value }));

    writeMindmap('mindmap_digital.json', sorted, '[collect-digital-mindmap]');
}

main().catch(e => {
    console.error('[collect-digital-mindmap] 오류:', e.message);
    process.exit(1);
});
