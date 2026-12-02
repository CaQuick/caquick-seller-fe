import { AUTH_URL } from '@/shared/config/env';

import { ApiError, type FieldErrors, classifyStatus, isForbiddenCode } from './errors';
import { requestHeaders, usesRefreshCookie } from './headers';
import { getSessionHooks, refreshOnce } from './session';

/** BE REST 에러 envelope(ApiResponseTemplate.ERROR). 로그인 성공 응답은 envelope 없이 본문 그대로다. */
interface RestErrorBody {
  message?: string;
  code?: number;
  errorCode?: string | null;
  /** ValidationPipe 400만 채운다: 필드별 위반 목록 */
  data?: { property: string; constraints: Record<string, string> }[] | null;
}

export interface RestOptions {
  body?: unknown;
  /** true면 Authorization 헤더를 붙인다(비밀번호 변경 등). 로그인·refresh·logout은 refresh 토큰(앱 바디·웹 쿠키)만 쓴다. */
  auth?: boolean;
}

/**
 * 401이지만 입력 오류라 refresh 대상이 아닌 코드. 그 밖의 401(토큰 만료, 계정 소멸 등)은 GraphQL과 같이 refresh를 1회 시도한다 —
 * 세션이 끝났으면 refresh 실패로 auth가 스토어를 비워 로그인 화면으로 보낸다.
 */
const INPUT_ERROR_CODES = new Set(['CURRENT_PASSWORD_INVALID']);

/** validation data[] → { 필드: 첫 위반 문구 }. 위반 문구가 없으면 BE message. */
export function toFieldErrors(body: RestErrorBody | null): FieldErrors | null {
  if (!Array.isArray(body?.data) || body.data.length === 0) return null;
  const map: FieldErrors = {};
  for (const { property, constraints } of body.data) {
    map[property] ??=
      Object.values(constraints)[0] ?? body.message ?? '입력값이 올바르지 않습니다.';
  }
  return map;
}

async function send(
  path: string,
  options: RestOptions,
): Promise<{ status: number; body: RestErrorBody | null }> {
  let res: Response;
  try {
    res = await fetch(`${AUTH_URL}${path}`, {
      method: 'POST',
      headers: requestHeaders(options.auth === true),
      // 웹은 교차 출처라 include여야 refresh 쿠키를 받고 보낸다
      ...(usesRefreshCookie() && { credentials: 'include' as const }),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('네트워크 오류', 'NETWORK', null, 0);
  }
  if (res.status === 204) return { status: 204, body: null };
  return { status: res.status, body: (await res.json().catch(() => null)) as RestErrorBody | null };
}

/**
 * `/auth/*` REST 호출. 앱은 X-Client: mobile로 refresh 토큰을 바디로 주고받고, 웹은 쿠키로 주고받는다.
 * `auth: true` 요청이 입력 오류가 아닌 401이면 refresh 1회 뒤 재시도하고, 세션 상태를 바꾸는 403 코드는 onForbidden에 넘긴다.
 * 로그인·refresh 자체는 결과를 auth feature가 해석한다.
 */
export async function authRequest<T>(path: string, options: RestOptions = {}): Promise<T> {
  let { status, body } = await send(path, options);
  if (
    options.auth &&
    status === 401 &&
    !INPUT_ERROR_CODES.has(body?.errorCode ?? '') &&
    (await refreshOnce())
  ) {
    ({ status, body } = await send(path, options));
  }
  if (status === 204) return undefined as T;
  if (status < 200 || status >= 300) {
    const code = body?.errorCode ?? null;
    if (options.auth && status === 403 && isForbiddenCode(code))
      getSessionHooks().onForbidden(code);
    throw new ApiError(
      body?.message ?? `요청 실패 (${status})`,
      classifyStatus(status),
      code,
      status,
      status === 400 ? toFieldErrors(body) : null,
    );
  }
  return body as T;
}

/** 로그인·refresh 응답. refresh 토큰은 앱(X-Client: mobile)만 바디로 받고, 웹은 HttpOnly 쿠키로 받아 바디에 없다. */
export interface CredentialSession {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  accountStatus: string;
  mustChangePassword: boolean;
  refreshToken?: string;
  refreshExpiresAt?: string;
}

/** 개발 빌드 전용 테스트 토큰. refresh 토큰이 없다 */
type DevTokenSession = Pick<CredentialSession, 'accessToken' | 'tokenType' | 'expiresInSeconds'>;

/** 앱은 저장한 토큰을 바디에 싣는다. 웹(null)은 바디 없이 쿠키만 보낸다 */
const tokenBody = (refreshToken: string | null) =>
  refreshToken === null ? undefined : { refreshToken };

export const sellerAuthApi = {
  login: (body: { username: string; password: string }) =>
    authRequest<CredentialSession>('/seller/login', { body }),
  refresh: (refreshToken: string | null) =>
    authRequest<CredentialSession>('/seller/refresh', { body: tokenBody(refreshToken) }),
  logout: (refreshToken: string | null) =>
    authRequest<void>('/seller/logout', { body: tokenBody(refreshToken) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    authRequest<{ ok: boolean }>('/seller/change-password', { auth: true, body }),
  /** 운영 번들에서는 __DEV__ 상수 접기로 요청 경로째 빠진다 */
  devIssueToken: (accountId: string) =>
    __DEV__
      ? authRequest<DevTokenSession>('/dev/issue-token', { body: { accountId } })
      : Promise.reject(new ApiError('개발 빌드 전용', 'FORBIDDEN', 'DEV_ONLY_ENDPOINT', 403)),
};
