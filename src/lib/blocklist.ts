import fs from 'fs';
import path from 'path';

// scripts/utils/blocklist.js 와 같은 목록·같은 비교 방식(빌드 시점 전용).
const squash = (value: unknown) => String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

export function loadBlocklist(file = process.env.TRENDING_BLOCKLIST || path.join(process.cwd(), 'data', 'blocklist.json')): string[] {
    let raw: string;
    try {
        raw = fs.readFileSync(file, 'utf8');
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw e;
    }
    const list: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!Array.isArray(list)) throw new Error('blocklist.json 은 문자열 배열이어야 합니다');
    const terms = list.map(squash);
    // 한 글자 이하 항목은 거의 모든 글을 걸러 쓸 수 없다. 조용히 버리면 그 이름이 계속 공개되므로 멈춘다.
    const short = terms.filter((term) => term.length < 2).length;
    if (short) throw new Error(`blocklist.json 에 두 글자 미만 항목 ${short}개가 있습니다`);
    return terms;
}

export function isBlocked(text: string, terms: string[]): boolean {
    const value = squash(text);
    return terms.some((term) => value.includes(term));
}
