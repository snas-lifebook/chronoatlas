# 영토 데이터 교차검증 (2026-12-13)

River 결정: 번들은 PD와 CC BY만(헌법 8). 다른 소스는 대조 검수에만 쓴다. 출처 대장은 [data/CROSSCHECK-SOURCES.md](../data/CROSSCHECK-SOURCES.md).

## 도구
| 명령 | 하는 일 | 산출 |
|---|---|---|
| `npm run qc:territory` | 앵커 도시 점 검사(연도별 기대 영토 안에 도시가 들어가나). FAIL이 있으면 exit 1 | `docs/qa/territory-anchors.md`, `data/qa/territory-anchors.json` |
| `python3 scripts/crosscheck-territory.py iou` | historical-basemaps 스냅샷(300·400·500·600)과 세력 면 겹침(IoU) | `docs/qa/territory-iou.md` |
| `npm run territory-fixes` | `data/territory-fixes.json` 손보정을 멱등 적용 | 버킷 geojson |

fetch-external 또는 finish를 다시 돌린 뒤에는 `npm run territory-fixes`를 한 번 더 돌린다(보정이 사라진다).
`npm run validate`는 `scripts/check-license-leak.mjs`로 public 데이터에 대조 전용 출처 표지가 없는지 막는다.

## 알려진 사실
- 407~414년 서로마 면에 라티움·에트루리아 구멍이 있었다(로마 22km 밖). `fix-west-latium-407-414`로 Natural Earth 육지(PD)를 합쳐 메웠다. 원인(원본 결손 대 우리 가공)은 원본을 다시 받지 않아 미확인.
- 대조 IoU: 400년 서로마 0.84, 동로마 0.75, 500년 동고트 0.81, 서고트 0.79, 동로마 0.82. 500년 반달 0.48과 사산조 0.5대는 낮아 확인 대상.
- 앵커의 기대 영토는 통설 상식(basis=common)이다. 사료 검증 전.
- 해안 도시가 near로 나오는 건 해안선 일반화(8~12km) 때문이다.
