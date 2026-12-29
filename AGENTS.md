# Trending Rankings

커뮤니티 이슈, 증권사 검색어, 글로벌 버즈 등을 수집해 "얼마나 핫한가"를 점수화하고 마인드맵으로 보여주는 서비스. 텔레그램 요약 발송도 겸함.

## Tech Stack
- Next.js 16 (App Router), React 19, Tailwind CSS 4
- Puppeteer + Cheerio (크롤링), node-cron (패키지는 있으나 이 저장소 내부에서는 실제 스케줄링에 쓰이지 않음 — 아래 Gotchas 참고)

## Commands
- `npm run collect:all` — 6개 수집기 순차 실행 (`collect:community`, `collect:stocks`, `collect:ipo`, `collect:global`, `collect:daiso`, `collect:digital`)
- `npm run generate` (`= generate:summary`) — 수집 데이터로 텔레그램용 요약(`summary.txt`) 생성
- `npm run build` — `collect:all` 실행 후 `next build`
- `npm run build:push` — build 후 `public/data`, `summary*.txt`, `public/donation-qr.png`를 git add/commit/push
- `npm run dev`, `npm run lint`, `npm start`

## Key Files
- `scripts/collect-*.js` — 소스별 크롤러 (community, stocks, ipo, global-buzz, daiso, digital)
- `scripts/generate-summary.js`
- `scripts/utils/korean-nlp.js`, `scripts/utils/kiwi_nlp.py` — 한국어 형태소 분석
- `public/data/*.json` — `mindmap.json`, `mindmap_stocks.json`, `mindmap_ipo.json`, `mindmap_daiso.json`, `mindmap_digital.json`, `global-buzz.json`
- `src/components/RealTimeRanking.tsx`, `RankingCard.tsx` — 마인드맵/랭킹 시각화

## Gotchas
- **`lib/filter.js`, `src/components/mindmap/`는 존재하지 않음.** 광고성 키워드 필터링 로직은 각 `scripts/collect-*.js` 안에 개별적으로 들어 있고, 마인드맵 시각화 컴포넌트는 `src/components/RealTimeRanking.tsx`/`RankingCard.tsx`임.
- 이 저장소의 실제 프로덕션 스케줄링은 node-cron이 아니라 **외부(Windows Task Scheduler)** 에서 트리거됨 — 별도 저장소인 `c:/github/scheduler`의 `cron-trending-rankings.mjs`/`run-trending-rankings-hidden.vbs`가 이 프로젝트의 `npm run build:push`류 작업을 시간 맞춰 실행함. 이 저장소 안에서 자체 크론을 새로 만들 필요는 없음.
- 새 커뮤니티 소스를 추가할 땐 `scripts/collect-newsite.js`를 만들고 `package.json`의 `collect:all` 체인에 추가.
- 화면이 비어 보이면 `public/data/mindmap.json`이 비어 있거나 수집 중 에러가 났을 가능성이 큼.
