// 첫 방문 안내(4단계). localStorage 'tour-seen-v1'에 본 기록을 남긴다.
import { useEffect, useState } from 'react';
import { Button, Card, Text } from '@astryxdesign/core';

export const TOUR_KEY = 'tour-seen-v1';

const WIDE = [
  ['지도를 움직여 보세요', '끌어서 옮기고 휠로 확대합니다. 도시나 인물을 누르면 설명이 뜹니다.'],
  ['시간을 옮기기', '아래 연도 막대를 끌거나 ← → 키를 누르면 그 해의 지도가 됩니다.'],
  ['장면과 전투', '왼쪽 「탐색」에서 지도·전투와 장면을 골라 바로 들어갑니다.'],
  ['찾기와 발표', '「검색」(⌘K)으로 사람과 장소를 찾고, 「발표」로 장면을 차례로 봅니다. 왼쪽 위를 누르면 처음으로 돌아옵니다.'],
];
// 휴대폰에는 탐색 창·검색 단추가 없다. 있는 것만 말한다.
const NARROW = [
  ['지도를 움직여 보세요', '끌어서 옮기고 두 손가락으로 확대합니다. 도시나 인물을 누르면 설명이 뜹니다.'],
  ['설명 읽기', '아래 시트를 올리면 그 해의 설명과 설명 카드를 볼 수 있습니다.'],
  ['발표로 훑기', '「발표」를 누르면 장면을 차례로 봅니다. 왼쪽 위 집 모양을 누르면 처음으로 돌아옵니다.'],
];

function markSeen() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* 저장이 막혀도 이번만 보인다 */ }
}

export function Tour({ narrow, onClose }: { narrow: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const close = () => { markSeen(); onClose(); };

  useEffect(() => {
    markSeen();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  const steps = narrow ? NARROW : WIDE;
  const at = Math.min(step, steps.length - 1);
  const [title, body] = steps[at];
  const last = at === steps.length - 1;

  return (
    <Card padding={3} elevation="high" className="shell-tour" role="dialog" aria-label="사용법 안내">
      <div className="tour-head">
        <Text size="sm" color="secondary">{at + 1} / {steps.length}</Text>
        <Button label="건너뛰기" variant="ghost" size="sm" onClick={close} />
      </div>
      <div className="tour-title">{title}</div>
      <Text size="sm" color="secondary">{body}</Text>
      <div className="tour-actions">
        <Button label="이전" variant="ghost" size="sm" isDisabled={at === 0} onClick={() => setStep(at - 1)} />
        <Button label={last ? '마침' : '다음'} size="sm" onClick={() => (last ? close() : setStep(at + 1))} />
      </div>
    </Card>
  );
}
