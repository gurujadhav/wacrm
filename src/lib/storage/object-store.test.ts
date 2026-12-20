import { describe, expect, it, vi } from 'vitest';
import {
  createR2Store,
  r2ConfigFromEnv,
  r2ObjectUrl,
  storageProvider,
  type R2Config,
} from './object-store';

const ACCOUNT = '11111111-2222-3333-4444-555555555555';
const PATH = `account-${ACCOUNT}/inbound/1-voice note.ogg`;

const config: R2Config = {
  accountId: 'acct123',
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'secret',
  bucket: 'wacrm-media',
  endpoint: 'https://acct123.r2.cloudflarestorage.com',
};

function fakeFetch(status = 200) {
  const calls: Request[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    calls.push(input as Request);
    const body = status < 300 ? null : '<Error><Code>Nope</Code></Error>';
    return new Response(body, { status });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('storageProvider', () => {
  it('defaults to supabase and switches only on r2', () => {
    expect(storageProvider({})).toBe('supabase');
    expect(storageProvider({ STORAGE_PROVIDER: 'supabase' })).toBe('supabase');
    expect(storageProvider({ STORAGE_PROVIDER: ' R2 ' })).toBe('r2');
  });
});

describe('r2ConfigFromEnv', () => {
  it('names every missing variable', () => {
    expect(() => r2ConfigFromEnv({ R2_BUCKET: 'b' })).toThrow(
      'R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY'
    );
  });

  it('builds the account endpoint unless one is given', () => {
    const env = {
      R2_ACCOUNT_ID: 'acct123',
      R2_ACCESS_KEY_ID: 'id',
      R2_SECRET_ACCESS_KEY: 'secret',
      R2_BUCKET: 'wacrm-media',
    };
    expect(r2ConfigFromEnv(env).endpoint).toBe(
      'https://acct123.r2.cloudflarestorage.com'
    );
    expect(
      r2ConfigFromEnv({
        ...env,
        R2_ENDPOINT: 'https://acct123.eu.r2.cloudflarestorage.com/',
      }).endpoint
    ).toBe('https://acct123.eu.r2.cloudflarestorage.com');
  });
});

describe('r2ObjectUrl', () => {
  it('keeps the media bucket as the first key segment so stored links map 1:1', () => {
    expect(r2ObjectUrl(config, 'chat-media', PATH)).toBe(
      `https://acct123.r2.cloudflarestorage.com/wacrm-media/chat-media/account-${ACCOUNT}/inbound/1-voice%20note.ogg`
    );
  });
});

describe('createR2Store', () => {
  it('presigns a GET for the requested lifetime', async () => {
    const url = new URL(
      (await createR2Store(config).signGet('chat-media', PATH, 900))!
    );
    expect(url.host).toBe('acct123.r2.cloudflarestorage.com');
    expect(url.pathname).toContain('/wacrm-media/chat-media/');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('caps presigned lifetimes at seven days', async () => {
    const url = new URL(
      (await createR2Store(config).signGet('chat-media', PATH, 30 * 86400))!
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe(String(7 * 86400));
  });

  it('signs Content-Type and Content-Length into an upload URL', async () => {
    const signed = await createR2Store(config).signPut(
      'chat-media',
      PATH,
      { contentType: 'audio/ogg', contentLength: 1234 },
      300
    );
    const url = new URL(signed.url);
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'content-length;content-type;host'
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(signed.headers).toEqual({ 'Content-Type': 'audio/ogg' });
  });

  it('refuses to overwrite unless upsert, like Supabase', async () => {
    const { fn, calls } = fakeFetch();
    const store = createR2Store(config, fn);
    expect(
      await store.put('chat-media', PATH, new Uint8Array([1, 2, 3]), {
        contentType: 'audio/ogg',
        cacheControl: '3600',
        upsert: false,
      })
    ).toEqual({ error: null });
    expect(calls[0].method).toBe('PUT');
    expect(calls[0].headers.get('if-none-match')).toBe('*');
    expect(calls[0].headers.get('content-type')).toBe('audio/ogg');
    expect(calls[0].headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 /);

    await store.put('chat-media', PATH, new Uint8Array([1]), {
      contentType: 'audio/ogg',
      cacheControl: '3600',
      upsert: true,
    });
    expect(calls[1].headers.get('if-none-match')).toBeNull();
  });

  it('reports an existing object as Supabase does', async () => {
    const { fn } = fakeFetch(412);
    const result = await createR2Store(config, fn).put(
      'chat-media',
      PATH,
      new Uint8Array([1]),
      {
        contentType: 'audio/ogg',
        cacheControl: '3600',
        upsert: false,
      }
    );
    expect(result.error?.message).toBe('The resource already exists');
  });

  it("applies the bucket's type and size limits before writing", async () => {
    const { fn, calls } = fakeFetch();
    const store = createR2Store(config, fn);
    const exe = await store.put('chat-media', PATH, new Uint8Array([1]), {
      contentType: 'application/x-msdownload',
      cacheControl: '3600',
      upsert: true,
    });
    expect(exe.error?.message).toMatch(/not supported/);
    const big = await store.put(
      'avatars',
      'u/avatar.png',
      new Uint8Array(3 * 1024 * 1024),
      {
        contentType: 'image/png',
        cacheControl: '3600',
        upsert: true,
      }
    );
    expect(big.error?.message).toMatch(/maximum allowed size/);
    expect(calls).toHaveLength(0);
  });

  it('deletes each object and surfaces R2 errors', async () => {
    const ok = fakeFetch(204);
    expect(
      await createR2Store(config, ok.fn).remove('chat-media', [
        PATH,
        `${PATH}2`,
      ])
    ).toEqual({
      error: null,
    });
    expect(ok.calls.map((c) => c.method)).toEqual(['DELETE', 'DELETE']);

    const denied = fakeFetch(403);
    const result = await createR2Store(config, denied.fn).remove('chat-media', [
      PATH,
    ]);
    expect(result.error?.message).toBe('R2 403 Nope');
  });
});
