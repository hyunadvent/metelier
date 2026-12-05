# pairV1: 선화 + 색칠본으로 색칠 그림 만들기 (첫 번째 방식, 보관)

선화와 색칠본 한 쌍에서 칸·번호·물감을 뽑아내는 첫 번째 로직이다. 지금 등록된 그림 패키지(`public/paintings/*`)는 모두 이 로직으로 만들었다.
그림마다 작은 문제가 계속 나와, 새 로직을 따로 만들기로 하고 이 폴더에 그대로 보관한다. 여기 코드는 고치지 않는다.

- `buildPainting.ts` 전체 과정과 기본값 (`buildFromPair`, `colorMismatch`)
- `alignColored.ts` 색칠본을 선화에 맞추기
- `colorEdges.ts` 색 경계에 보이지 않는 선 더하기
- `fromPair.ts` 칸 나누기와 칸 색
- `mergeSameColor.ts` 같은 번호 작은 칸 합치기
- `paintingRecipes.ts` 그림마다 원본과 설정
- `rebuild.ts` 그림 제작 도구(`/editor.html`) 콘솔의 `metelier.rebuild()`, `metelier.measure()`

함께 쓰는 것은 이 폴더 밖에 있다: `../segment.ts` (선으로 칸 나누기, 거리 계산), `../exportPainting.ts` (그림 패키지 형식과 저장).
