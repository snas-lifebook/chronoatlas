# 객체 규칙: 누를 수 있는 것은 모두 같은 모양으로 열린다

카드 순서는 언제나 **종류 → 그림(없으면 글자·기호) → 이름 → 기간 → 설명 → 항목(출처 포함) → 버튼**이다. 설명이 없으면 「설명이 아직 없다.」라고 적는다. 지어내지 않는다.

| 화면 종류 | id | 데이터가 사는 곳 | 설명 |
|---|---|---|---|
| 인물·사건·집단·제도·저작·시대 | `<type>:<이름>` | 정본 → `graph.json` | 정본 |
| 도시·지역·강·바다·섬 등(장소) | `place:<이름>` | 정본 → `graph.json`, `settlements.geojson` kind | 정본 |
| 나라 | `territory:<한글 이름>` | `layers/territory/`(Cliopatria) | `polity-entity.json`으로 이은 정본 객체의 것 |
| 속주·지역 면 | `admin:…` | `admin_regions.geojson` | 아직 없음 |
| 주변 민족 면 | `people-area:<이름>` | `data/overlays/*-peoples.json`(교보재) | 정본에 같은 이름이 있으면 그것 |
| 원정로 | `<경로>@n` | `movements.geojson` | 아직 없음 |
| 지형지물 | `landmark:…` | `landmarks.geojson`(외부) | 있으면 영어 원문 |

## 새로 넣을 때
- 나라 이름은 `data/overlays/polity-ko.json`에 한글을 넣는다(`test/objects.test.ts`가 막는다).
- 나라를 정본 객체와 이으려면 `data/overlays/polity-entity.json`에 「한글 이름: id」 한 줄. 정본에 없으면 `proposals/`로 제안한다.
- 새 클릭 레이어를 만들면 위 표에 줄을 더하고 `Inspector.tsx`의 `Shell`을 쓴다.

## 아직 빈 것(2026-12-31)
- 나라 441개 중 정본 객체(설명)와 이어진 것은 18개.
- 그림: 인물 263명 중 86명 없음, 장소 236곳 중 229곳 없음. 없으면 기호로 통일한다.
- 강 선과 바다 면은 눌리지 않는다. 정본에 장소로 있는 강·바다는 점을 눌러 연다.
