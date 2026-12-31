# MODELS: 모델링 시각화 (AI와 사람이 같이 보는 설계도)

**이 문서를 고칠 때.** 모델(스키마·State·Scene·엔진 반환 API)이 바뀌는 커밋은 이 문서의 해당 도식을 같은 커밋에서 고친다. 데이터 모델 도식의 zod 부분은 `scripts/models-diagram.mjs`가 생성한다(2026-09-17부터). 스키마를 바꾸면 그 스크립트를 다시 돌린다. 테스트가 낡은 블록을 잡는다.

이 문서는 지금 코드(2026-09-16 상태)와 `docs/OVERHAUL.md` 전면 개선(2026-09-17 착수, 슬라이스 I)이 계획한 모델을 함께 그린다. 계획 단계인 것(미시지도 레지스트리·말판 v2·전투 재생·북마크·DEM 두 층)은 아직 코드에 없다 — 세부 규칙은 여기 적지 않고 `OVERHAUL.md`와 계획 문서로 링크만 한다(CONSTITUTION 0-4).

## 1. 모듈 지도

무엇을 보여주나: 부팅 흐름과 모듈 사이 호출 관계, 그리고 초기 번들에 실리는 것과 나중에 `import()`되는 것의 경계.

```mermaid
flowchart LR
  subgraph init["초기 번들"]
    main["main.tsx"]
    store["store (state.ts)"]
    App["App.tsx"]
    engine["engine.ts"]
    micro["micro.ts (신설)"]
    micromaps["micromaps.ts (신설)<br/>색인만, 수백 바이트"]
    bookmarks["bookmarks.ts (신설)"]
    token3d["token3d.ts (II: 깃발·문장·명패·군단 무리)"]
  end
  subgraph lazy["지연 청크"]
    battle["battle.ts (신설)"]
    Callouts["Callouts.tsx"]
    BattleBar["BattleBar.tsx"]
    MobileSheet["MobileSheet.tsx (≤620px)"]
    BannerCard["BannerCard.tsx (II: 선택한 장군만)"]
    Inspector["Inspector.tsx (IV: 객체 → 장면 칩)"]
    microJson["data/micromaps/id.json"]
  end
  engine -->|"createToken · setLegions"| token3d
  App -->|"React.lazy, sel이 person일 때"| BannerCard

  main -->|"만든다"| store
  main -->|"렌더한다"| App
  store -->|"구독"| App
  store -->|"구독"| engine
  App -->|"생성·제어한다"| engine
  engine -->|"호출한다"| micro
  engine -->|"색인 읽는다 + microMapAt()"| micromaps
  micromaps -->|"import()"| microJson
  engine -->|"import()"| battle
  App -->|"React.lazy"| Callouts
  Callouts -->|"구독 (onMicro)"| engine
  Callouts -->|"resolveCallouts()"| micro
  App -->|"띄운다"| BattleBar
  BattleBar -->|"구독 (onBattle·onFrame)"| engine
  App -->|"부른다"| bookmarks
  App -->|"좁으면 띄운다"| MobileSheet
  MobileSheet -->|"구독 (onBattle)"| engine
```

정본: [OVERHAUL.md §3.1](OVERHAUL.md) 아키텍처 그림, [계획 1/4](plans/2026-09-17-overhaul-I-1-foundation.md) Task 1.3·1.4, [계획 3/4](plans/2026-09-17-overhaul-I-3-battle.md) Task 4.3.

## 2. 데이터 모델

무엇을 보여주나: 상태·장면·미시지도·말판·프레임·북마크가 서로를 참조하는 방식. 필드 이름은 스키마·계획 문서에 적힌 것 그대로다.

```mermaid
classDiagram
  class State {
    +number year
    +string sel
    +string[] layers
    +View view
    +string ds
    +string scene
    +LonLat center
    +number zoom
    +number pitch
    +number bearing
    +Skin skin
    +string board
    +number phase
    +boolean present
  }
  class Scene {
    +string id
    +string title
    +number year
    +string micro
    +string board
    +number phase
    +string group
    +Skin skin
    +string[] layers
  }
  class Frame {
    +number i
    +number frac
    +Phase phase
    +Phase next
    +string caption
    +string cite
    +Quote quote
  }
  class FrameUnit {
    +number opacity
  }
  class BookmarkStore {
    +string key
    +boolean available
  }
  class ContinentalMeta {
    +string encoding
    +number minzoom
    +number maxzoom
    +number exaggeration
    +number quant_m
    +string credit
  }
  State ..> Scene : scene(id)로 참조
  Scene ..> MicroMap : micro(id)로 참조
  Scene ..> Board : board(id)로 참조
  Frame "1" *-- "many" FrameUnit : units
  Frame "1" o-- "many" Arrow : arrows
  Frame "1" o-- "many" Clash : clashes
  Frame "1" o-- "0..1" Quote : quote
  Frame ..> Board : interpolate(board, t)의 결과
  FrameUnit --|> Unit
  BookmarkStore "1" o-- "many" Scene : items (group = 내 북마크)
  ContinentalMeta ..> MicroMapDem : 인셋 폴더에도 같은 모양의 meta.json이 있다

  note for Unit "런타임 형태는 두 군데에 따로 있다: schema/board.ts의 zod Unit(검증용)과 src/board.ts의 BoardUnit 인터페이스(zod 없이 런타임이 쓰는 순수 타입). 번들에 zod를 안 싣기 위한 의도된 중복이다(src/board.ts 머리말)."
```

위는 **손으로 그린 런타임 타입**(zod가 아닌 것: State·Scene·Frame·북마크·DEM meta)이고, 아래 블록은 **zod 스키마에서 생성**한다. 같은 클래스 이름(MicroMap·Board·Unit …)을 두 도식이 공유한다.

<!-- generated:schema -->
_생성됨: `node --experimental-strip-types scripts/models-diagram.mjs` (zod schema/micromap.ts · schema/board.ts). 손으로 고치지 않는다._

```mermaid
classDiagram
  class MicroMap {
    +string id
    +string title
    +number year
    +literal(true) teaching
    +string source
    +MicroMapHome home
    +MicroMapView view
    +boolean demCoast?
    +string[] hide?
    +Basemap basemap?
    +MicroMapDem dem?
    +MicroMapLandcover landcover?
    +string board?
    +MicroFeature[] features
    +Callout[] callouts?
  }
  class MicroMapHome {
    +[number,number] at
    +number minZoom
    +number span
  }
  class MicroMapView {
    +[number,number] center
    +number zoom
    +number pitch?
    +number bearing?
  }
  class MicroMapDem {
    +string dir
    +number minzoom?
    +number maxzoom?
  }
  class MicroMapLandcover {
    +string dir
    +number minzoom?
    +number maxzoom?
    +number opacity?
  }
  class MicroFeature {
    +literal(Feature) type
    +MicroFeatureProperties properties
    +MicroFeatureGeometry geometry
  }
  class MicroFeatureProperties {
    +string id
    +string name_ko
    +string name_la?
    +enum(oppidum|inner_line|outer_line|camp|redoubt|gaul_camp|hill|river|plain|trap|ditch|building|theatre|forum|temple|field|wall|boundary|gate|circus|road|lighthouse|island|causeway|harbor|district|cape|lake) kind
    +enum(확정|근사|복원|논쟁) grade
    +string source
    +string note_ko?
    +string wiki?
    +number built_year?
    +number gone_year?
  }
  class MicroFeatureGeometry {
    +enum(Point|LineString|Polygon|MultiLineString|MultiPolygon) type
    +any coordinates
  }
  class Callout {
    +string id
    +enum(terrain|unit|event) topic?
    +number from_year?
    +number to_year?
    +{feature} | {lnglat} | {unit} anchor
    +enum(left|right) side
    +number num
    +string title
    +string body
    +string cite?
    +CalloutLinks[] links?
    +CalloutImage image?
  }
  class CalloutLinks {
    +string label
    +string url
  }
  class CalloutImage {
    +string url
    +string credit
    +string alt
  }
  class Basemap {
    +string id
    +string file
    +BasemapCorners corners
    +number opacity?
    +number min_zoom?
    +number from_year?
    +string title?
    +string caveat?
    +string short_caveat?
    +string source?
    +number rms_m?
  }
  class BasemapCorners {
    +number w
    +number e
    +number n
    +number s
  }
  class Board {
    +string id
    +string title
    +number year
    +string event?
    +[number,number] center
    +number zoom?
    +number bearing?
    +literal(true) teaching
    +string source
    +BoardDots dots?
    +Phase[] phases
  }
  class BoardDots {
    +number men?
    +Record~string,number~ unsized?
  }
  class Phase {
    +number t
    +string title
    +string note?
    +Unit[] units
    +string caption?
    +string cite?
    +Quote quote?
    +Arrow[] arrows?
    +Clash[] clashes?
  }
  class Unit {
    +string id
    +[number,number] at
    +string actor
    +enum(infantry|cavalry|light|elephant|command|fleet) arm
    +string label
    +number strength?
    +number facing?
    +string entity?
    +enum(active|routed|destroyed) status?
    +[number,number][] path?
    +UnitShape shape?
  }
  class UnitShape {
    +[number,number][] front
    +[number,number][] back
  }
  class Quote {
    +string text
    +string who
    +string cite
  }
  class Arrow {
    +[number,number] from
    +[number,number] to
    +[number,number] via?
    +string actor
    +enum(advance|retreat|flank) kind
  }
  class Clash {
    +[number,number] at
    +string label?
  }
  MicroMap "1" *-- "1" MicroMapHome : home
  MicroMap "1" *-- "1" MicroMapView : view
  MicroMap "1" *-- "0..1" Basemap : basemap
  MicroMap "1" *-- "0..1" MicroMapDem : dem
  MicroMap "1" *-- "0..1" MicroMapLandcover : landcover
  MicroMap "1" o-- "many" MicroFeature : features
  MicroMap "1" o-- "many" Callout : callouts
  MicroFeature "1" *-- "1" MicroFeatureProperties : properties
  MicroFeature "1" *-- "1" MicroFeatureGeometry : geometry
  Callout "1" o-- "many" CalloutLinks : links
  Callout "1" *-- "0..1" CalloutImage : image
  Basemap "1" *-- "1" BasemapCorners : corners
  Board "1" *-- "0..1" BoardDots : dots
  Board "1" o-- "many" Phase : phases
  Phase "1" o-- "many" Unit : units
  Phase "1" *-- "0..1" Quote : quote
  Phase "1" o-- "many" Arrow : arrows
  Phase "1" o-- "many" Clash : clashes
  Unit "1" *-- "0..1" UnitShape : shape
```
<!-- /generated -->

정본: [schema/micromap.ts](../schema/micromap.ts)·[schema/board.ts](../schema/board.ts)(생성 블록은 `scripts/models-diagram.mjs`가 여기서 읽는다. `test/models.test.ts`가 최신인지 지킨다), [src/board.ts](../src/board.ts) `interpolate`/`Frame`(계획 3/4 Task 4.2), [src/bookmarks.ts](../src/bookmarks.ts)(계획 4/4 Task 6.1), [OVERHAUL.md §3.2](OVERHAUL.md) 데이터 계약.

## 3. 데이터 흐름: 미시지도 진입·이탈

무엇을 보여주나: 지도가 미시 축척에 들어가고 나올 때 어떤 모듈이 어떤 순서로 불리는가. 전투 재생이 있으면 그 위에 얹힌다.

```mermaid
sequenceDiagram
  participant Map as 지도(MapLibre)
  participant Engine as engine.ts
  participant Micromaps as micromaps.ts
  participant Micro as micro.ts
  participant Battle as battle.ts
  participant Callouts as Callouts.tsx

  Map->>Engine: moveend 또는 장면 적용
  Engine->>Micromaps: microMapAt(zoom, center) 또는 scene.micro
  Micromaps-->>Engine: id 또는 null
  alt id가 이전과 다르다
    Engine->>Micromaps: loadMicro(id) [import()]
    Micromaps-->>Engine: MicroMapDef
    Engine->>Micro: enter(def)
    Micro->>Map: micro 소스 setData(features)
    Micro->>Map: 베이스맵 이미지 소스 교체
    Micro->>Map: hide 그룹(기본 movements) 숨김
    opt def.dem 있음
      Micro->>Map: setTerrain(dem-id) 인셋 전환
    end
    opt def.board 있음
      Engine->>Battle: import('./battle') 최초 1회
      Engine->>Battle: setBoard(board, phase)
    end
    Engine->>Callouts: onMicro(def) + lazy 로드
    Callouts->>Micro: resolveCallouts(def, unitAt)
  end
  Note over Map,Callouts: 재생 중이면 rAF마다 프레임을 다시 그린다(도식 4)
  Map->>Engine: moveend (문턱 밖으로 나감)
  Engine->>Micro: leave()
  Micro->>Map: micro 소스 비움, setTerrain(대륙 dem)으로 복귀
  Engine->>Battle: setBoard(null) — 재생 중이면 멈춘다
```

정본: [OVERHAUL.md §3.3](OVERHAUL.md) 데이터 흐름 1~5행, [계획 1/4](plans/2026-09-17-overhaul-I-1-foundation.md) Task 1.4 Step 3(`syncDetailMaps`), [계획 3/4](plans/2026-09-17-overhaul-I-3-battle.md) Task 4.3 Step 2.

## 4. 전투 재생 상태

무엇을 보여주나: 재생 버튼을 눌렀을 때 `battle.ts`의 rAF 루프가 도는 상태와 전환 조건.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> playing: play()
  playing --> playing: rAF tick, 페이즈 경계 아님
  playing --> holdForQuote: 페이즈 경계 도달, 그 페이즈에 quote 있음
  holdForQuote --> playing: 1.5초 경과
  playing --> ended: t가 마지막 페이즈
  playing --> idle: pause() 또는 seek()
  holdForQuote --> idle: pause() 또는 seek()
  idle --> idle: seek(t), 정지 상태 스크럽
  ended --> playing: play(), t를 0으로 되돌리고 다시 재생
  ended --> idle: seek(t)
```

페이즈 전환은 1.5초 고정, 재생 속도 조절 UI는 없다. 단축키는 `P`(재생·정지), `.`·`,`(한 페이즈 앞뒤)다.

정본: [OVERHAUL.md §3.6](OVERHAUL.md) 「재생 규칙」, [계획 3/4](plans/2026-09-17-overhaul-I-3-battle.md) Task 4.3 `step()` 함수.

## 5. DEM 두 층

무엇을 보여주나: 대륙 지형과 미시지도 인셋 지형이 서로 다른 소스·굽는 스크립트·해상도를 갖고, 미시 진입 시 소스가 바뀌는 구조.

```mermaid
flowchart TB
  ETOPO["ETOPO 2022 15초 표면 고도<br/>NOAA NCEI, 자유 이용<br/>DOI 10.25921/fd45-gt74"] --> bakeC["scripts/bake-dem.py continental"]
  bakeC --> terrainDir["public/datasets/rome/terrain/<br/>z0~7, 커밋됨 + meta.json"]
  terrainDir --> demSrc["엔진 'dem' 소스<br/>raster-dem, terrarium"]

  COP["Copernicus GLO-30<br/>AWS 공개 버킷, 출처 표기 조건"] --> bakeI["scripts/bake-dem.py inset id"]
  bakeI --> insetDir["public/datasets/rome/terrain-id/<br/>z8~12, 커밋됨, meta.json 없음"]
  insetDir --> demInsetSrc["엔진 'dem-id' 소스<br/>범위·해상도는 micromap.dem 블록이 정본"]

  demSrc -->|"미시지도 진입: setTerrain 전환"| demInsetSrc
  demInsetSrc -->|"이탈: setTerrain 복귀"| demSrc
```

인셋은 별도 `meta.json`을 두지 않는다 — 범위(`home.at`±`home.span`)와 줌 범위는 각 미시지도 파일의 `dem` 블록이 유일한 정본이다(같은 숫자를 두 곳에 적지 않는다, CONSTITUTION 0-4). AWS Terrain Tiles(옛 파이프라인, `AGENTS.md` 「기하 3D 지형」 절)는 라이선스가 섞여 있어 이 계획에서 걷어낸다.

정본: [OVERHAUL.md §3.7](OVERHAUL.md), [계획 2/4](plans/2026-09-17-overhaul-I-2-dem-micromaps.md) Task 2.1~2.3, [scripts/bake-dem.py](../scripts/bake-dem.py)(계획에서 신설).

## 6. 레이어 그룹과 스킨

무엇을 보여주나: 엔진 `LAYER_GROUPS`(지금 코드, `src/map/engine.ts:206`)에 실재하는 그룹과 그 데이터 출처. `alesia`·`roma`·`alexandria`·`board`는 이번 개선으로 바뀐다.

| 그룹 | 층(요약) | 출처 | 비고 |
|---|---|---|---|
| `plains` | plains-granary·barren·line·label | 교보재(`data/overlays/pack-plains.json`) | 세력이 아니라 지리. 장면이 켤 때만 |
| `territory` | territory-fill·outline·label 등 | 정본 어댑터 산출물(`layers/territory.geojson`) | |
| `admin_regions` | admin-line | 정본 어댑터 산출물 + 교보재 색 오버라이드(`pack-polity-colors.json`) | 기하는 정본, 색만 덮는다 |
| `settlements` | settle-major·minor·라벨 | 정본 어댑터 산출물(`layers/settlements.geojson`) | |
| `battles` | battle | 정본 어댑터 산출물(`layers/battles.geojson`) | 정본 전투 전부(69개) |
| `story_battles` | pack-battle·label | 교보재(`data/overlays/pack-battles.json`) | 이 발표가 말하는 전투만 |
| `movements` | movement·halo·arrow·seq | 정본 산출물(`layers/movements.geojson`) + 교보재(`pack-pompey.json`) 합성 | 미시지도 기본 `hide` 대상 |
| `relief` | relief·hillshade | 정본 파이프라인 래스터 / DEM(도식 5) | DEM이 있으면 hillshade가 relief.jpg를 대체 |
| `bathy` | bathy | 정본 파이프라인 래스터(`fetch-external`) | |
| `rivers` | rivers-major·minor | 정본 어댑터 산출물 | |
| `labels` | label-settle-1~5·label-sea·region-name | 정본 어댑터 산출물(settlements 재사용) | III(R34): rank 5단 = 포인트 수·차수·종류. 바다는 자간 벌린 흐린 글자 |
| `landmarks` | landmark-region_labels·pleiades 등 | 정본 어댑터 산출물(`layers/landmarks.geojson`, Pleiades) | |
| `graph` | ego-edge | 정본 그래프 산출물(`graph.json`) | 노드·이름표는 다른 층이 그린다 |
| `board` | board-unit·label (지금) | 말판(`data/boards/*.json`) | 계획: `battle.ts`의 `BATTLE_LAYERS` 7종으로 교체 |
| `people` | people-dot·pad·label·standard·force | 교보재(`data/overlays/pack-peoples.json`) | |
| `alesia`/`roma`/`alexandria` | 각 지도 하드코딩 31개 층 | 교보재 하드코딩(`pack-alesia.json` 등) | 계획: 사라지고 `micro`(레지스트리, `data/micromaps/*.json`)로 대체 |

계획이 끝나면 `alesia`·`roma`·`alexandria` 세 그룹은 없어지고 `micro`(범용 렌더러, `micro-basemap`~`micro-label`) 하나가 그 자리를 대신한다.

**스킨(II·III).** `style.ts MAP` 여섯 벌(light·dark·oldmap·press·campaign·satellite). 스킨 조건은 전부 `engine.ts activeSkin` 한 곳에서 갈린다: `campaign`은 두 겹 국경(`territory-casing`)·연도 리본(CSS)·Cinzel 두 줄 이름표, `satellite`(`isImagery`)는 `imagery` 래스터가 land·relief·bathy·고도색을 대신하고 바다 마스크가 `fill`이 아니라 `satellite-sea.png` 래스터다(같은 id `ocean-mask`). 폴리티 색은 `pack-polity-colors` → 기타중립이면 `color`(이름 해시) → 세력색 순(`polityColor`).

정본: [src/map/engine.ts](../src/map/engine.ts) `LAYER_GROUPS`(206행), [src/packData.ts](../src/packData.ts), [OVERHAUL.md §3.1](OVERHAUL.md) 「지금과 달라지는 것」.

## 7. 슬라이스 지도

무엇을 보여주나: 전면 개선 네 슬라이스가 어느 순서로 나오고 각각 어떤 모델(도식 2의 클래스)을 만지는가.

```mermaid
flowchart LR
  I["I. 발표 장면·미시지도<br/>(지금 이 계획)"] --> II["II. 시각 문법<br/>(대륙 축척)"]
  II --> III["III. 데이터 기반"]
  III --> IV["IV. 플랫폼"]

  I -.모델.-> I1["MicroMapDef · MicroHome<br/>BoardData · Phase · Unit<br/>Arrow · Clash · Quote · Frame<br/>BookmarkStore · ContinentalMeta · TerrainInset"]
  II -.모델.-> II1["Skin campaign v2 · token3d(깃발·명패·무리) · BannerCard"]
  III -.모델.-> III1["territory 속성 span_from·span_to·color<br/>settlements rank 1~5 · Skin satellite(imagery)"]
  IV -.모델.-> IV1["Scene.events(사건 링크) · Board.event<br/>BookmarkStore group(묶음 내보내기)"]
```

네 슬라이스 전부 2026-09-17에 닫혔다(II: `OVERHAUL-II.md`, III: `OVERHAUL-III.md`, IV: `OVERHAUL-IV.md`). 스킨·장기말은 코드 모델(도식 6 「스킨」 절)이고 zod 스키마가 아니라 도식 2에 들어가지 않는다.

정본: [OVERHAUL.md §2](OVERHAUL.md) 분해 표, [OVERHAUL.md §4](OVERHAUL.md) 슬라이스 II~IV 범위.
