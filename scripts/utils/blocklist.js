// 삭제 요청을 받은 이름·낱말을 공개 화면과 요약에서 뺀다.
// 목록 파일(data/blocklist.json, 문자열 배열)은 그 자체가 개인정보라 git 에 올리지 않는다. 없으면 아무것도 거르지 않는다.
const fs = require('fs');
const path = require('path');

const DEFAULT_FILE = path.join(__dirname, '..', '..', 'data', 'blocklist.json');

const squash = (value) => String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function loadBlocklist(file = process.env.TRENDING_BLOCKLIST || DEFAULT_FILE) {
    let raw;
    try {
        raw = fs.readFileSync(file, 'utf8');
    } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
    }
    // 목록이 있는데 읽지 못하면 걸러야 할 이름이 공개되므로 실행을 멈춘다.
    const list = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!Array.isArray(list)) throw new Error('blocklist.json 은 문자열 배열이어야 합니다');
    const terms = list.map(squash);
    // 한 글자 이하 항목은 거의 모든 글을 걸러 쓸 수 없다. 조용히 버리면 그 이름이 계속 공개되므로 멈춘다.
    const short = terms.filter((term) => term.length < 2).length;
    if (short) throw new Error(`blocklist.json 에 두 글자 미만 항목 ${short}개가 있습니다`);
    return terms;
}

function isBlocked(text, terms = loadBlocklist()) {
    const value = squash(text);
    return terms.some((term) => value.includes(term));
}

function dropBlockedLines(text, terms = loadBlocklist()) {
    return String(text).split('\n').filter((line) => !isBlocked(line, terms)).join('\n');
}

module.exports = { loadBlocklist, isBlocked, dropBlockedLines };
