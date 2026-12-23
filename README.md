# 암장 혼잡도

소모임·당근 모임에 올라온 서울 클라이밍 정모를 하루 3번 모아, 즐겨찾는 암장이 이번 주 언제 붐빌지 보여주는 웹앱. 크루 정모 신청 인원만 세며, 개인 이용객은 포함하지 않는다.

- 앱: https://climb-crowd.vercel.app
- 설계: `docs/superpowers/specs/2026-10-23-climb-crowd-design.md`

## 구조

- `app/`, `components/` — Next.js 웹앱 (Vercel). `/api/week`가 이번 주 정모를 내려주고, 화면은 브라우저 설정(시간대·즐겨찾기)으로 계산한다.
- `scraper/` — 수집기. GitHub Actions(`.github/workflows/scrape.yml`)가 하루 3번 `pnpm scrape` 실행. GitHub 예약 실행은 몇 시간씩 밀리기 때문에 매시간 깨우고, `--if-due`가 KST 06/11/17시 이후 구간마다 한 번만 수집한다(`schedule.ts`).
  - 예정 정모의 절반 넘게 한꺼번에 사라지면 사이트 변경으로 보고 삭제하지 않으며, 실행을 실패로 처리한다.
  - 당근 검색은 며칠씩 "검색 결과가 없어요"만 돌려줄 때가 있다. 빈 검색이 하나라도 있으면 전에 찾은 모임을 모두 다시 방문하고, 절반을 넘으면 Actions 경고를 남긴다. 이 동안 새 모임은 찾지 못한다.
  - 찾은 모임 수가 최근 2주 중앙값의 절반에 못 미치면 실행을 실패로 처리한다.
- `lib/` — 공용 코드: DB(`db.ts`, `store.ts`), 암장 목록과 매칭(`gyms/`), KST 시간 계산, 공휴일(`holidays.ts`), 최근 8주 정모로 낸 평소 인원(`usual.ts`).

## 환경 변수

| 이름 | 쓰는 곳 |
|---|---|
| `DATABASE_URL` | Neon Postgres. Vercel 프로젝트와 GitHub Secrets에 등록 |
| `ADMIN_KEY` | 관리 화면 키. Vercel에 등록 |

`vercel env pull .env.local`로 로컬에 받는다.

## 자주 쓰는 명령

```bash
pnpm test                 # 테스트
pnpm lint && pnpm typecheck  # CI(.github/workflows/ci.yml)에서도 실행
pnpm dev                  # 로컬 실행
pnpm scrape --dry         # 실제 사이트를 수집해 로컬 PGlite(.scrape-dry/)에 저장
gh workflow run scrape.yml  # 수집 수동 실행
```

## 관리 화면

`https://climb-crowd.vercel.app/admin` — `ADMIN_KEY`로 로그인한다(쿠키 30일 유지). 암장에 연결되지 않은 정모 장소를 골라 별칭으로 연결한다. 문구를 그대로 두면 똑같은 문구에만, 줄임말만 남기면(예: `종숲`) 그 말이 들어간 모든 정모에 적용된다.

## 화면

- 지도: 고른 날의 암장별 정모 인원. 겹치는 핀은 옆으로 조금 밀어 보여주므로(`lib/pins.ts`) 넓게 볼 때는 실제 위치와 약간 다를 수 있다.
- 내 암장: 즐겨찾기 암장을 고르고 7일 막대로 비교한다. 모든 암장이 같은 눈금(붐빔 기준의 두 배)을 쓴다. 나흘째부터는 신청이 덜 모인 것으로 보고 흐리게 표시한다.
- 제목에 "대관"이 있으면 핀과 막대에 표시한다. 인원은 합계에 그대로 포함한다.
- 제목이 암장 강습(예: "강습모임", "체험수업")이면 정모로 세지 않는다. 저장은 하고 화면과 평소 인원에서만 뺀다.

## 알려진 한계

- 소모임 웹 검색은 지역을 무시하고 약 100개 모임만 보여준다.
- 모임 페이지는 가까운 정모만 담는다(소모임 4개, 당근 5개). 그 이후 정모는 보이지 않는다.
- 소모임의 시간 미정 정모는 자정으로 저장된다. 합계에 넣지 않고 "시간 미정"으로 따로 보여준다.
- 암장 목록은 holday.rocks 서울 목록(`lib/gyms/seoul-gyms.json`) 기준이다.
- 공휴일은 2027년까지 들어 있다. 매년 `lib/holidays.ts`에 다음 해를 추가해야 한다.
