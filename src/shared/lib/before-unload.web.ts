import { useEffect } from 'react';

/** 켜져 있는 동안 새로고침·탭 닫기에 브라우저 확인 창을 띄운다(문구는 브라우저가 정한다) */
export function useBeforeUnload(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    // 화면마다 다른 참조여야 한 화면이 거둘 때 다른 화면의 경고가 남는다
    const confirmLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 예전 브라우저는 returnValue가 있어야 확인 창을 띄운다
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [enabled]);
}
