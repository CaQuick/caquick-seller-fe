import { useEffect } from 'react';

const confirmLeave = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  // 예전 브라우저는 returnValue가 있어야 확인 창을 띄운다
  e.returnValue = true;
};

/** 켜져 있는 동안 새로고침·탭 닫기에 브라우저 확인 창을 띄운다(문구는 브라우저가 정한다) */
export function useBeforeUnload(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [enabled]);
}
