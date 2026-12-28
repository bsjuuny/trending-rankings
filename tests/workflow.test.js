const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const body = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'deploy.yml'), 'utf8');

test('TRD-03: 비밀값은 env 와 액션 입력으로만 전달한다', () => {
    for (const line of body.split(/\r?\n/)) {
        if (!line.includes('${{ secrets.') || line.trim().startsWith('#')) continue;
        assert.match(line.trim(), /^([A-Z_]+|server|username|password): \$\{\{ secrets\.[A-Z_]+ \}\}$/);
    }
});

test('TRD-02: self-hosted job 은 꺼져 있고 자동 트리거가 없다(러너 서비스 제거는 별도 확인)', () => {
    assert.doesNotMatch(body, /runs-on:\s*self-hosted/);
    assert.match(body, /^    if: false$/m);
    assert.doesNotMatch(body, /^  (push|schedule|pull_request):/m);
});

test('TRD-02 부분 완화: 최소 권한, 액션 해시 고정', () => {
    assert.match(body, /permissions:\s+contents: read/);
    for (const [, ref] of body.matchAll(/uses:\s*[^@\s]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
});
