# 닷 추천 프론트엔드 방향: 구현 미리보기 우선

> **[OWNER-FE-DESIGN-2STAGE-20261209 · ACTIVE · owner directive]** Web GPT-6.2 Sol High (owner-designated role) directly owns design reference creation, refinement, actual frontend implementation and backend connection; no default Astra Max design delegation. Round 1: three genuinely distinct concepts as three separate high-resolution images → owner selects direction. Round 2: two separate refined concepts → owner approves and freezes reference; optional final consolidation image only if needed. Follow [central policy](https://github.com/hibi89/hackathon-command-center-2026/blob/cc09262eb2283fdd8a7b5b53763c63cbea749ad6/docs/strategy/FRONTEND_METHOD_03_DIRECT_WEB_20261204.md) and the existing reference fidelity protocol. Keep Forge constraints, approved functionality, security, accessibility and P1/P2 gates. Design creation is separate from independent UX review; retain central V3.2 Luna EH separate audit B and real-environment execution.
> The older preview-first recommendation below is retained as historical/optional implementation advice, not an alternative owner-approval or design-delegation policy.

- 프로젝트: HAE-TrustFlow / Atlassian Codegeist 2026
- 작성: 2026-12-03 KST
- 상태: 별도 추천안. 최종 디자인 채택, 운영 코드 반영, Forge 검증 및 배포는 아직 하지 않았다.
- 비교 기준: [기존 프론트엔드 참조 재현 프로토콜](FRONTEND_REFERENCE_FIDELITY_PROTOCOL.md)과 [UX 설계](UX_DESIGN_SYSTEM.md). 기존 문서·P2 판정·SWU 범위는 그대로 유지한다.
- 검토한 코드 기준: `feature/forge-p1`의 `36a28f7502c7098947ecb3d7240714b7b06996c7`.

## 무엇을 다르게 하나

| 구분 | 기존 프로토콜 | 닷 추천안 |
| --- | --- | --- |
| 기준 시점 | 승인된 이미지의 규격을 고정한 뒤 React 구현·비교 | 이미지로 방향만 고른 뒤 좁은 Jira 패널용 React 핵심 화면을 먼저 만들어 확인. 최종 승인은 렌더링 화면을 보고 결정 |
| 유지하는 기준 | 치수·토큰·컴포넌트 명세, 실제 스크린샷과 차이 확인, 기능·접근성 검증 | 모두 유지. 승인된 브라우저 렌더·소스 버전을 이후 시각 회귀 기준으로 추가 |
| 실제 적용 | 기존 Forge UI 계약·권한·검증 절차 유지 | 승인된 컴포넌트를 재사용. 별도 HTML 앱을 운영하거나 디자인을 다시 베끼지 않음 |

이미지는 의도와 분위기의 기준이지, 좁은 패널·모바일 배치나 접근성을 정의하는 계약은 아니다. 승인 전 시제품은 폐기 가능한 실험이며 저장소의 실사용 UI를 바꾸지 않는다. 여러 스타일을 비교해야 한다면 다른 기능 화면이 아니라 **같은 핵심 화면과 같은 데이터**를 놓고 비교한다.

## 단계별 실행

1. **방향과 핵심 상태를 고른다.** 첫 실험 후보는 Signal Atlas의 ‘Jira QA와 Confluence 기록의 충돌 → 쓰기 차단’. 검은 항해 지도, 앰버 차단 상태, 연두 재확인 버튼을 시그니처로 삼고, 넓은 콘셉트 이미지를 좁은 패널에 그대로 압축하지 않는다.
2. **한 화면을 React로 구현한다.** 제목·간격·대비·색·경고 톤을 CSS 토큰으로 분리하고, 근거 카드와 판단 영역은 HTML/React, 연결선과 지도 격자는 반응형 SVG로 구성한다. 그래프에 의존하지 않도록 원문 근거 목록을 펼칠 수 있게 둔다. 기존 Forge UI의 데이터 형식을 참고하되 시제품은 별도의 합성 데이터를 주입하고 실제 플랫폼 API를 호출하지 않는다. 전체 목업을 배경으로 깔지 않는다.
3. **같은 화면을 렌더링해서 비교한다.** 샘플 뷰포트 360/420/580 CSS px로 시작하되 실제 Forge 패널 폭은 별도로 측정한다. 고정 데이터·브라우저·폰트·테마·DPR로 캡처하고, Jira 바깥 틀이 아닌 앱 영역을 본다. 이미지 차이만 점수화하지 말고 정보 순서, 겹침, 줄바꿈, 대비, 키보드, 좁은 폭의 조작 가능성을 확인한다.
4. **사용자가 브라우저 화면을 보고 승인한다.** 승인한 경우 참조 이미지 버전과 허용 차이, 뷰포트·샘플·컴포넌트·폰트 및 캡처를 같이 고정한다. 승인한 렌더를 구현 회귀 기준으로 쓰고, 원본 이미지는 디자인 의도 및 출처의 기준으로 남긴다. 루틴한 보정은 작업자가 맡고, 시각 방향이나 의미를 바꾸는 변경만 다시 확인한다.
5. **승인받은 UI만 기존 앱에 연결한다.** `apps/forge/src/ui/main.tsx`, ProofGraph/ClaimExplorer의 기존 읽기·상태 계약을 확인하고 UI 계층만 연결한다. 권한·실행·쓰기 차단은 서버 결과를 그대로 사용하며 시제품에 있는 상태를 실데이터로 단정하지 않는다. 로딩·비어 있음·권한 부족·최신성 오류·충돌·승인·결과 불명 등을 확인하고, 실제 Jira/Forge 좁은 패널과 프로젝트 페이지는 승인된 개발 환경에서 별도 검증한다. 호스트 UI, 운영 배포, 권한 변경은 범위 밖이다.

## 첫 시제품에서 확인한 기술과 범위

- 가역적인 별도 React 컴포넌트: React / React DOM **18.3.1**, CSS, 인라인 SVG. `esbuild 0.25.12`로 한 파일짜리 오프라인 HTML 미리보기를 만들었다. 이 HTML은 검토용 산출물이지 두 번째 제품 코드베이스가 아니다.
- Chromium + Playwright로 **360·420·580 CSS px** 검증. 모두 가로 넘침 없음, 키보드로 합성 재확인 실행, 근거 추적 목록 펼치기, 원격 HTTP 요청 및 런타임 오류 없음을 확인했다. 420 CSS px·DPR 2에서 PNG를 실제 렌더링으로 캡처했다.
- 산출물 이름: `Signal-Atlas-420px.png`, `Signal-Atlas-Preview.html`. 미리보기의 **Recheck evidence**는 샘플의 기존 충돌만 반환한다. 실제 Jira 쓰기, 프로젝트 앱 통합, 실환경 배포, 독립 UX 심사, 정식 스냅샷 회귀, 디자인 승인·점수는 **미검증 또는 미실행**이다.
- 다음 승인 지점: 현재 시제품의 색·지도·정보 밀도가 마음에 드는지, 그리고 좁은 패널에서 차단 결론을 지도보다 앞으로 올릴지 확인한다. 이후 동일 코드의 앱 연결 여부와 범위를 결정한다.
