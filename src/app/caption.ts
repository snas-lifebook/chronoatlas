// 타임라인·내보내기·북마크 자막: 그 해까지 일어난 사건 중 가장 최근 것. 오래됐거나(maxGap) 아직 안 일어났으면 비운다.
// 상한이 없어서 BC 216에 BC 60 삼두정치가, BC 48에 BC 44 암살이 붙었다(BACKLOG 2026-09-12).
export const captionAt = (events: { year: number; label: string }[], year: number, maxGap = 3): string | undefined =>
  events.reduce<{ year: number; label: string } | null>((b, e) => (e.year <= year && year - e.year <= maxGap && (!b || e.year > b.year) ? e : b), null)?.label;
