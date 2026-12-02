import { type ReactNode } from 'react';

/** 네이티브는 기기 화면이 곧 폰 폭이라 그대로 그린다(웹은 phone-column.web.tsx) */
export function PhoneColumn({ children }: { children: ReactNode }) {
  return children;
}
