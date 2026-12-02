import { Platform } from 'react-native';

import { ApiError } from './errors';
import { PingDocument } from './ping';
import { registerSessionHooks, resetSessionHooks } from './session';
import { disposeWsClient, subscribe } from './ws-client';

/**
 * 실제 graphql-ws 클라이언트 + 가짜 서버(WebSocket). BE처럼 연결은 토큰과 무관하게 받고,
 * 구독마다 connection_init에 실린 토큰을 검사해 무효면 UNAUTHENTICATED next + complete로 거절한다.
 * 메시지는 실제 소켓처럼 한 건씩 별도 태스크(setImmediate)로 온다.
 */
interface Message {
  id?: string;
  type: string;
  payload?: { authorization?: string };
}

const server = {
  valid: new Set<string>(),
  sockets: [] as FakeSocket[],
  /** connection_init에 실린 토큰(없으면 null) */
  inits: [] as (string | null)[],
  subscribes: 0,
  rejected: 0,
  reset() {
    this.valid.clear();
    this.sockets = [];
    this.inits = [];
    this.subscribes = 0;
    this.rejected = 0;
  },
  /** 열린 소켓의 구독 전부에 이벤트 1건 */
  publish(data: unknown) {
    for (const socket of this.sockets)
      for (const id of socket.subs) socket.reply({ id, type: 'next', payload: { data } });
  },
  /** BE 재시작(배포) — 서버 쪽에서 모든 소켓을 닫는다 */
  restart() {
    for (const socket of this.sockets) socket.drop(1012);
  },
};

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = FakeSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  token: string | null = null;
  readonly subs = new Set<string>();

  constructor() {
    server.sockets.push(this);
    setImmediate(() => {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    });
  }

  send(raw: string) {
    const msg = JSON.parse(raw) as Message;
    if (msg.type === 'connection_init') {
      this.token = msg.payload?.authorization?.replace('Bearer ', '') ?? null;
      server.inits.push(this.token);
      this.reply({ type: 'connection_ack' });
    } else if (msg.type === 'ping') {
      this.reply({ type: 'pong' });
    } else if (msg.type === 'subscribe') {
      server.subscribes += 1;
      if (this.token && server.valid.has(this.token)) {
        this.subs.add(msg.id!);
        return;
      }
      server.rejected += 1;
      const extensions = {
        code: 'INVALID_ACCESS_TOKEN',
        classification: 'UNAUTHENTICATED',
        statusCode: 401,
      };
      this.reply({
        id: msg.id,
        type: 'next',
        payload: { errors: [{ message: '액세스 토큰이 유효하지 않습니다.', extensions }] },
      });
      this.reply({ id: msg.id, type: 'complete' });
    } else if (msg.type === 'complete') {
      this.subs.delete(msg.id!);
    }
  }

  reply(msg: object) {
    setImmediate(() => {
      if (this.readyState === FakeSocket.OPEN) this.onmessage?.({ data: JSON.stringify(msg) });
    });
  }

  close(code = 1000, reason = '') {
    if (this.readyState >= FakeSocket.CLOSING) return;
    this.readyState = FakeSocket.CLOSING;
    this.subs.clear();
    setImmediate(() => {
      this.readyState = FakeSocket.CLOSED;
      this.onclose?.({ code, reason });
    });
  }

  drop(code: number) {
    if (this.readyState >= FakeSocket.CLOSING) return;
    this.readyState = FakeSocket.CLOSED;
    this.subs.clear();
    setImmediate(() => this.onclose?.({ code, reason: '' }));
  }
}

/** 기본 refresh: 새 토큰(T2, T3…)을 발급하고 서버가 받게 한다 */
function issueToken(): Promise<boolean> {
  session.refreshes += 1;
  session.token = `T${++session.issued}`;
  server.valid.add(session.token);
  return Promise.resolve(true);
}

const session = {
  token: null as string | null,
  expiresAt: null as number | null,
  refreshes: 0,
  issued: 1,
  refresh: issueToken,
};

function signIn(expiresAt: number | null = null) {
  Object.assign(session, { token: 'T1', expiresAt, refreshes: 0, issued: 1, refresh: issueToken });
  server.valid.add('T1');
}

/** 메시지 왕복·promise 체인을 끝까지 흘린다(setImmediate는 진짜, setTimeout은 가짜) */
async function settle() {
  for (let i = 0; i < 40; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** graphql-ws 재시도 대기(1~2초)를 넘긴다 */
async function waitRetry() {
  await jest.advanceTimersByTimeAsync(2_000);
  await settle();
}

const sinks = () => ({
  next: jest.fn(),
  error: jest.fn((_error: unknown) => undefined),
  complete: jest.fn(),
});
const pong = { ping: 'pong' };
const originalWebSocket = globalThis.WebSocket;

describe('ws 구독 인증 복구(가짜 서버)', () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, 'WebSocket', { value: FakeSocket, configurable: true });
  });
  afterAll(() => {
    Object.defineProperty(globalThis, 'WebSocket', {
      value: originalWebSocket,
      configurable: true,
    });
  });
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    server.reset();
    registerSessionHooks({
      getAccessToken: () => session.token,
      getAccessTokenExpiresAt: () => session.expiresAt,
      refresh: () => session.refresh(),
    });
  });
  afterEach(async () => {
    disposeWsClient();
    await settle();
    resetSessionHooks();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('반증: 만료 토큰으로 다시 붙어 구독이 UNAUTHENTICATED + complete로 거절되면 refresh 뒤 다시 구독해 다음 이벤트를 받는다', async () => {
    signIn();
    const orders = sinks();
    const chats = sinks();
    subscribe(PingDocument, undefined, orders);
    subscribe(PingDocument, undefined, chats);
    await settle();
    expect(server.inits).toEqual(['T1']);

    // 탭이 숨은 사이 만료(만료 시각을 모르는 토큰) → BE 재배포로 다시 붙는다
    server.valid.delete('T1');
    server.restart();
    await waitRetry();
    expect(server.rejected).toBe(2);
    expect(session.refreshes).toBe(1);
    expect(server.inits).toEqual(['T1', 'T1', 'T2']);

    server.publish(pong);
    await settle();
    for (const sink of [orders, chats]) {
      expect(sink.next).toHaveBeenCalledWith(pong);
      expect(sink.error).not.toHaveBeenCalled();
      expect(sink.complete).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['이미 만료됨', -1_000, ['T1', 'T2'], 1],
    ['30초 남음', 30_000, ['T1', 'T2'], 1],
    ['2분 남음', 120_000, ['T1', 'T1'], 0],
  ])(
    '반증: 웹은 다시 붙을 때 토큰이 %s이면 붙기 전에 갱신한다(거절 0건)',
    async (_label, remaining, inits, refreshes) => {
      jest.replaceProperty(Platform, 'OS', 'web');
      signIn(Date.now() + 600_000);
      const sink = sinks();
      subscribe(PingDocument, undefined, sink);
      await settle();

      // 숨은 탭에서 선제 갱신 없이 시간이 흘렀다
      jest.setSystemTime(session.expiresAt! - remaining);
      if (remaining <= 0) server.valid.delete('T1');
      server.restart();
      await waitRetry();
      expect(server.inits).toEqual(inits);
      expect(session.refreshes).toBe(refreshes);
      expect(server.rejected).toBe(0);

      server.publish(pong);
      await settle();
      expect(sink.next).toHaveBeenCalledWith(pong);
    },
  );

  it('앱은 만료 토큰으로 다시 붙어 한 번 거절된 뒤 구독 단위로 복구한다', async () => {
    signIn(Date.now() + 600_000);
    const sink = sinks();
    subscribe(PingDocument, undefined, sink);
    await settle();

    jest.setSystemTime(session.expiresAt! + 1_000);
    server.valid.delete('T1');
    server.restart();
    await waitRetry();
    expect(server.inits).toEqual(['T1', 'T1', 'T2']);
    expect(server.rejected).toBe(1);

    server.publish(pong);
    await settle();
    expect(sink.next).toHaveBeenCalledWith(pong);
    expect(sink.error).not.toHaveBeenCalled();
  });

  it('반증: 열린 소켓의 토큰이 만료된 뒤 새 구독이 거절되면 갱신한 토큰으로 다시 붙는다(기존 구독도 함께)', async () => {
    signIn();
    const orders = sinks();
    subscribe(PingDocument, undefined, orders);
    await settle();

    // 소켓은 살아 있고 그 토큰만 만료 — 새 구독은 연결 때 실은 토큰으로 인증된다
    server.valid.delete('T1');
    const room = sinks();
    subscribe(PingDocument, undefined, room);
    await settle();
    await waitRetry();
    expect(server.rejected).toBe(1);
    expect(server.inits).toEqual(['T1', 'T2']);

    server.publish(pong);
    await settle();
    expect(orders.next).toHaveBeenCalledWith(pong);
    expect(room.next).toHaveBeenCalledWith(pong);
    expect(room.error).not.toHaveBeenCalled();
  });

  it('반증: 갱신한 토큰도 곧바로 거절되면 한 번만 다시 걸고 멈춘다', async () => {
    signIn();
    // refresh는 성공하지만 서버가 새 토큰도 받지 않는다
    session.refresh = () => {
      session.refreshes += 1;
      session.token = `T${++session.issued}`;
      return Promise.resolve(true);
    };
    server.valid.delete('T1');
    const sink = sinks();
    subscribe(PingDocument, undefined, sink);
    await settle();
    await jest.advanceTimersByTimeAsync(300_000);
    await settle();

    expect(server.rejected).toBe(2);
    expect(session.refreshes).toBe(1);
    expect(sink.error).toHaveBeenCalledTimes(1);
    expect(sink.error.mock.calls[0]![0]).toMatchObject({ code: 'INVALID_ACCESS_TOKEN' });
  });

  it('반증: 다시 건 구독이 오래 살다가 또 거절되면(다음 만료) 다시 갱신한다', async () => {
    signIn();
    server.valid.delete('T1');
    const sink = sinks();
    subscribe(PingDocument, undefined, sink);
    await settle();
    expect(server.inits).toEqual(['T1', 'T2']);

    await jest.advanceTimersByTimeAsync(61_000);
    server.valid.delete('T2');
    server.restart();
    await waitRetry();
    expect(server.rejected).toBe(2);
    expect(session.refreshes).toBe(2);

    server.publish(pong);
    await settle();
    expect(sink.next).toHaveBeenCalledWith(pong);
    expect(sink.error).not.toHaveBeenCalled();
  });

  it('refresh가 실패해 세션이 끝나면 다시 걸지 않고 UNAUTHENTICATED를 준다', async () => {
    signIn();
    session.refresh = () => {
      session.refreshes += 1;
      session.token = null;
      return Promise.resolve(false);
    };
    server.valid.delete('T1');
    const sink = sinks();
    subscribe(PingDocument, undefined, sink);
    await settle();
    await jest.advanceTimersByTimeAsync(60_000);
    await settle();

    expect(server.subscribes).toBe(1);
    expect(session.refreshes).toBe(1);
    expect(sink.error).toHaveBeenCalledTimes(1);
    expect(sink.error.mock.calls[0]![0]).toBeInstanceOf(ApiError);
    expect(sink.error.mock.calls[0]![0]).toMatchObject({
      classification: 'UNAUTHENTICATED',
      message: '세션이 만료되었습니다.',
    });
  });

  it('반증: 장애로 갱신하지 못하면(실패·예외) 세션이 남아 있는 동안 간격을 두고 다시 갱신해 구독한다', async () => {
    signIn();
    const outage = [() => Promise.reject(new Error('네트워크')), () => Promise.resolve(false)];
    session.refresh = () => {
      const fail = outage.shift();
      if (!fail) return issueToken();
      session.refreshes += 1;
      return fail();
    };
    server.valid.delete('T1');
    const sink = sinks();
    subscribe(PingDocument, undefined, sink);
    await settle();
    expect(session.refreshes).toBe(1);

    await waitRetry();
    expect(session.refreshes).toBe(2);
    await jest.advanceTimersByTimeAsync(3_000);
    await settle();
    expect(session.refreshes).toBe(3);
    expect(server.inits.at(-1)).toBe('T2');

    server.publish(pong);
    await settle();
    expect(sink.next).toHaveBeenCalledWith(pong);
    expect(sink.error).not.toHaveBeenCalled();
  });

  it('반증: 갱신 중이거나 다시 시도를 기다리는 사이 끊은 구독은 다시 걸지 않는다', async () => {
    signIn();
    let release!: (ok: boolean) => void;
    session.refresh = () => {
      session.refreshes += 1;
      return new Promise((resolve) => (release = resolve));
    };
    server.valid.delete('T1');
    const stop = subscribe(PingDocument, undefined, sinks());
    await settle();
    stop();
    session.token = 'T2';
    server.valid.add('T2');
    release(true);
    await waitRetry();
    expect(server.subscribes).toBe(1);

    // 장애 뒤 재시도 대기 중에 끊으면 다시 갱신하지 않는다
    session.token = 'T1';
    session.refreshes = 0;
    session.refresh = () => {
      session.refreshes += 1;
      return Promise.resolve(false);
    };
    const stopLater = subscribe(PingDocument, undefined, sinks());
    await settle();
    expect(session.refreshes).toBe(1);
    stopLater();
    await jest.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(session.refreshes).toBe(1);
  });
});
