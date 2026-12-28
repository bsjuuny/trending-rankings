const cheerio = require('cheerio');
const KoreanNLP = require('./utils/korean-nlp');
const { fetchDaumTrendKeywords } = require('./utils/daum-trends');
const { parseLenientJson, collapseWhitespace } = require('./utils/lenient-json');
const fs = require('fs');
const path = require('path');
const { dropBlockedLines } = require('./utils/blocklist');

// .env 및 .env.local 수동 로드 로직 (node 직접 실행 대응)
const loadEnv = () => {
    ['.env', '.env.local'].forEach(file => {
        const envPath = path.resolve(process.cwd(), file);
        if (fs.existsSync(envPath)) {
            const content = fs.readFileSync(envPath, 'utf8');
            content.split('\n').forEach(line => {
                const parts = line.split('=');
                if (parts.length >= 2) {
                    const key = parts[0].trim();
                    const value = parts.slice(1).join('=').trim().replace(/^["']|["']$/g, '');
                    if (key && value) {
                        process.env[key] = value; // 덮어씌우기 허용
                    }
                }
            });
        }
    });
};
loadEnv();

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function getKeywordScores(texts) {
    if (typeof KoreanNLP.getTrendScores === 'function') {
        return KoreanNLP.getTrendScores(texts);
    }
    if (typeof KoreanNLP.getFrequencies === 'function') {
        return KoreanNLP.getFrequencies(texts);
    }

    console.warn('[generate-summary] KoreanNLP scoring method is unavailable. Falling back to a basic frequency map.');
    const fallbackScores = {};
    texts
        .flatMap(text => String(text || '').split(/\s+/))
        .map(word => word.trim())
        .filter(word => word.length >= 2)
        .forEach(word => {
            fallbackScores[word] = (fallbackScores[word] || 0) + 1;
        });
    return fallbackScores;
}

async function getSignalRankings() {
    try {
        const response = await fetch('https://api.signal.bz/news/realtime', {
            headers: { 'User-Agent': USER_AGENT }
        });
        const data = await response.json();
        return data.top10.slice(0, 10).map((item, i) => `${i + 1}. ${item.keyword}`).join('\n');
    } catch (e) {
        console.warn(`[generate-summary] getSignalRankings failed: ${e.message}`);
        return '데이터를 가져올 수 없습니다.';
    }
}

async function getNateRankings() {
    try {
        const response = await fetch('https://www.nate.com/js/data/jsonLiveKeywordDataV1.js', {
            headers: { 'User-Agent': USER_AGENT }
        });
        const buffer = await response.arrayBuffer();
        const decoder = new TextDecoder('euc-kr');
        const text = decoder.decode(buffer);
        const data = parseLenientJson(text);
        return data.slice(0, 10).map((item, i) => `${i + 1}. ${collapseWhitespace(item[4])}`).join('\n');
    } catch (e) {
        console.warn(`[generate-summary] getNateRankings failed: ${e.message}`);
        return '데이터를 가져올 수 없습니다.';
    }
}

async function getGoogleTrends() {
    try {
        const response = await fetch('https://trends.google.com/trending/rss?geo=KR', {
            headers: { 'User-Agent': USER_AGENT }
        });
        const xml = await response.text();
        const $ = cheerio.load(xml, { xmlMode: true });
        const items = [];
        $('item').each((i, el) => {
            const keyword = $(el).children('title').text().trim();
            if (keyword && items.length < 10) {
                items.push(`${items.length + 1}. ${keyword}`);
            }
        });
        return items.join('\n');
    } catch (e) {
        console.warn(`[generate-summary] getGoogleTrends failed: ${e.message}`);
        return '데이터를 가져올 수 없습니다.';
    }
}

async function getDaumRankings() {
    try {
        const keywords = await fetchDaumTrendKeywords(cheerio, 10);
        if (keywords.length > 0) {
            return keywords.map((k, i) => `${i + 1}. ${k}`).join('\n');
        }
        return '데이터를 가져올 수 없습니다.';
    } catch (e) {
        console.warn(`[generate-summary] getDaumRankings failed: ${e.message}`);
        return '데이터를 가져올 수 없습니다.';
    }
}

// 텔레그램 요약용 키워드만 만든다. 웹용 mindmap.json은 collect-community-mindmap.js가 담당한다.
async function getCommunityKeywords() {
    const titles = [];
    try {
        const response1 = await fetch('https://m.ruliweb.com/best', { headers: { 'User-Agent': USER_AGENT } });
        const html1 = await response1.text();
        const $1 = cheerio.load(html1);
        $1('.subject').each((i, el) => titles.push($1(el).text().trim()));

        const response2 = await fetch('https://pann.nate.com/talk/ranking', { headers: { 'User-Agent': USER_AGENT } });
        const html2 = await response2.text();
        const $2 = cheerio.load(html2);
        $2('.tit').each((i, el) => titles.push($2(el).text().trim()));
    } catch (e) { console.error('Community fetch error:', e); }

    const wordCounts = getKeywordScores(titles);


    const sortedWords = Object.entries(wordCounts)
        .sort((a, b) => b[1] - a[1])
        .filter(w => w[1] > 1);

    const keywords = sortedWords.slice(0, 20);
    if (keywords.length > 0) {
        return keywords.map((w, i) => `${i + 1}. ${w[0]} (${w[1]}점)`).join('\n');
    }
    return '데이터를 가져올 수 없습니다.';
}

async function getJSONMindmap(fs, filename, title) {
    try {
        const filePath = `public/data/${filename}`;
        if (!fs.existsSync(filePath)) return '데이터가 아직 준비되지 않았습니다.';
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const items = Array.isArray(data) ? data : (data.items || []);
        const keywords = items.slice(0, 20); // 상위 20개
        if (keywords.length > 0) {
            return keywords.map((w, i) => `${i + 1}. ${w.text} (${w.value}점)`).join('\n');
        }
        return '수집된 키워드가 없습니다.';
    } catch (e) {
        console.warn(`[generate-summary] getJSONMindmap(${filename}) failed: ${e.message}`);
        return '데이터를 가져올 수 없습니다.';
    }
}

// 로그에 봇 토큰이 남지 않게 가린다.
function hideToken(text) {
    return String(text).replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[token]').replace(/(--token\s+)("[^"]*"|\S+)/g, '$1[token]');
}

async function main() {
    const fs = require('fs');
    const [nate, google, signal, daum, comm] = await Promise.all([
        getNateRankings(),
        getGoogleTrends(),
        getSignalRankings(),
        getDaumRankings(),
        getCommunityKeywords()
    ]);

    // 주식 및 공모주 마인드맵 추가 로드
    const stocksBuzz = await getJSONMindmap(fs, 'mindmap_stocks.json', '주식 트렌드');
    const ipoBuzz = await getJSONMindmap(fs, 'mindmap_ipo.json', '공모주 트렌드');

    const escapeHTML = (str) => str.replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);

    const formatSection = (title, icon, data) => {
        const lines = data.split('\n');
        const formattedData = lines.map(line => `  ${line}`).join('\n');
        return `<b>${icon} ${title}</b>\n${escapeHTML(formattedData)}`;
    };

    // 1. 메인 리포트 (포털 실시간 순위 중심)
    const mainSummary = dropBlockedLines([
        formatSection('Nate 이슈', '🏙', nate),
        '',
        formatSection('Google Trends', '🔍', google),
        '',
        formatSection('Daum 트렌드', '🟡', daum),
        '',
        formatSection('Signal.bz', '🚥', signal),
    ].join('\n'));

    // 2. 통합 인텔리전스 버즈 리포트 (커뮤니티 + 마인드맵)
    const buzzSummary = dropBlockedLines([
        formatSection('종합 커뮤니티 트렌드 (TOP 20)', '🔥', comm),
        '',
        formatSection('주식 트렌드 마인드맵 (TOP 20)', '📈', stocksBuzz),
        '',
        formatSection('공모주 트렌드 마인드맵 (TOP 20)', '💎', ipoBuzz),
    ].join('\n'));

    fs.writeFileSync('summary_main.txt', mainSummary, 'utf8');
    fs.writeFileSync('summary_buzz.txt', buzzSummary, 'utf8');
    console.log('Dual-bot summaries generated successfully.');

    if (process.argv.includes('--send')) {
        // 일요일 알림 건너뜀 (실행 자체가 07~23시로 제한되어 있어 새벽 quiet-hour 체크는 불필요)
        const nowKST = new Date(Date.now() + (new Date().getTimezoneOffset() + 540) * 60000);
        const day = nowKST.getDay(); // 0: 일요일
        const isForce = process.argv.includes('--force');

        if (day === 0 && !isForce) {
            console.log('[scheduler] 일요일은 텔레그램 알림을 발송하지 않습니다. (강제 발송 시 --force 사용)');
            return;
        }

        try {
            const { execSync } = require('child_process');
            const notifyScript = 'C:/github/antigravity-bot/scripts/notify.mjs';
            const gap = '\u200B\n\n';

            // 1. 메인 리포트 발송 (기존 봇)
            const mainToken = process.env.TELEGRAM_BOT_TOKEN;
            console.log('Sending Main Report...');
            execSync(`node ${notifyScript} --prefix "📑 [Main Rankings]" --html --force --token "${mainToken}"`, {
                input: gap + mainSummary, encoding: 'utf-8', windowsHide: true
            });

            // 2. 인텔리전스 버즈 발송 (새로운 전용 봇)
            const buzzToken = process.env.TELEGRAM_BOT_TOKEN_BUZZ || mainToken;
            console.log('Sending Intelligence Buzz Report via dedicated bot...');
            
            execSync(`node ${notifyScript} --prefix "🧠 [Intelligence Buzz]" --html --force --token "${buzzToken}"`, {
                input: gap + buzzSummary, 
                encoding: 'utf-8', 
                windowsHide: true
            });
            
            console.log('✅ All specialized Telegram reports sent successfully.');
        } catch (e) {
            // 실행 실패 메시지에는 --token 값이 든 명령줄이 그대로 담긴다.
            console.error('❌ Failed to send Telegram summary:', hideToken(e.message));
        }
    }
}

main();
