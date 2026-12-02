/** 네이티브는 새로고침·탭 닫기가 없다. 화면 안 이탈은 각 화면의 확인 시트가 맡는다(웹은 before-unload.web.ts) */
export const useBeforeUnload = (_enabled: boolean) => undefined;
