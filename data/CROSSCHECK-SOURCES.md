# 대조 검수 전용 출처 대장

2026-12-13 River 결정: 번들은 PD와 CC BY만(헌법 8). 아래 출처는 **내려받아 대조에만** 쓰고 `public/` 배포물에 넣지 않는다.
원본은 `data/external/crosscheck/`(gitignore). 유출 게이트는 `scripts/check-license-leak.mjs`(validate에서 실행).
이 파일은 손으로 관리한다(`fetch-external.ts`가 덮어쓰는 `data/external/LICENSES.md`와 분리).

| 출처 | 라이선스 | 확인 | 쓸 곳 | 받은 것 |
|---|---|---|---|---|
| historical-basemaps (aourednik) | GPL-3.0 | 2026-12-13 레포 LICENSE 전문과 GitHub API로 직접 확인 | 연도별 세력 면 겹침 대조(world_300/400/500/600 등) | 아직 없음. 받기 전 River 허락 필요(4개 약 4.3MB) |
| AWMC geodata | ODbL-1.0 (BACKLOG 판정. 일부 문서는 CC BY-NC로 적혀 불일치, 어느 쪽이든 번들 불가) | 라이선스 미재확인 | 해안·행정 경계 대조 | 아직 없음 |
| DARE 지명 | CC BY-SA 3.0 (BACKLOG 판정. 타일 서비스는 CC BY 4.0으로 광고, 별개) | 미재확인 | 지명 좌표 대조 | 아직 없음 |

## 규칙
- 대조 결과(플래그, 처리 사유)만 `docs/qa/`와 `data/qa/`에 커밋한다. 기하는 커밋하지 않는다.
- 보정은 우리가 직접 그린 기하, 또는 CC BY·PD 근거(Pleiades 앵커, 고전 출처)로만 번들한다.
- 새 대조 소스를 받으면 여기에 한 줄 적고 `check-license-leak.mjs`의 BANNED 표지에도 넣는다.
