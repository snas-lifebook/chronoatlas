// 지연 청크 하나가 실패해도 앱 전체가 내려앉지 않게: Suspense + 에러 경계. React.lazy는 거절을 기억하므로 복구는 새로고침(상태는 URL에 있다).
import { Component, Suspense, type ReactNode } from 'react';

export const Notice = ({ text }: { text: string }) => (
  <div className="shell-notice" role="alert">{text} <button type="button" onClick={() => location.reload()}>새로고침</button></div>
);

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Notice text="화면 일부를 불러오지 못했어요." /> : this.props.children; }
}

export const Safe = ({ children }: { children: ReactNode }) => <Boundary><Suspense fallback={null}>{children}</Suspense></Boundary>;
