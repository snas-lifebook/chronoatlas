// 객체 공통 규칙(docs/OBJECTS.md): 무엇을 눌러도 종류·이름·기간·설명·출처가 같은 순서로 나온다. 정본 객체가 아닌 것(나라·속주·지형지물·원정로)의 판정은 여기서.
import POLITY_ENTITY from '../data/overlays/polity-entity.json';

export const NO_DESC = '설명이 아직 없다.';
export const KIND_KO: Record<string, string> = { person: '인물', place: '장소', event: '사건', group: '집단', institution: '제도', faction: '파벌', office: '관직', work: '저작', period: '시대' };
/** settlements의 kind → 화면 분류. 「장소」 하나로 뭉치지 않는다. */
export const PLACE_KO: Record<string, string> = { city: '도시', region: '지역', building: '건물', river: '강', island: '섬', sea: '바다', battlefield: '전장', mountain: '산', cape: '곶', lake: '호수' };

type Props = Record<string, any>;
/** 나라는 시간 조각 id가 아니라 이름으로 고른다. 해를 옮겨도 같은 객체다. */
export const territorySel = (p: Props) => `territory:${p.name}`;
/** 그 해의 조각. 없으면 live=false로 아무 조각(이름·존속 기간용). 옛 주소(territory:Name:106:label)와 영문 이름도 받는다. */
export function territoryAt(features: { properties: Props }[], sel: string, year: number): { p: Props; live: boolean } | null {
  const key = sel.split(':')[1];
  const same = features.filter(f => f.properties.name === key || f.properties.name_en === key).map(f => f.properties);
  const now = same.find(p => (p.valid_from ?? -1e6) <= year && year < (p.valid_to ?? 1e6));
  return now ? { p: now, live: true } : same[0] ? { p: same[0], live: false } : null;
}
export const polityEntity = (name: string): string | null => (POLITY_ENTITY as Record<string, string>)[name] ?? null;
