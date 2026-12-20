import { beforeEach, describe, expect, it, vi } from 'vitest';

const ACCOUNT = '11111111-2222-3333-4444-555555555555';
const USER = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const h = vi.hoisted(() => ({ session: 'member' as 'member' | 'none' }));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: vi.fn(async () => {
    if (h.session === 'none')
      throw Object.assign(new Error('unauthorized'), { status: 401 });
    return { accountId: ACCOUNT, userId: USER };
  }),
  toErrorResponse: vi.fn((err: { status?: number }) =>
    Response.json({ error: 'auth' }, { status: err.status ?? 500 })
  ),
}));

vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: () => ({}) }));

import { POST } from './route';
import { __resetObjectStore } from '@/lib/storage/object-store';

function call(body: unknown) {
  return POST(
    new Request('http://localhost/api/media/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
}

const R2_ENV = {
  STORAGE_PROVIDER: 'r2',
  R2_ACCOUNT_ID: 'acct123',
  R2_ACCESS_KEY_ID: 'id',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_BUCKET: 'wacrm-media',
};

beforeEach(() => {
  h.session = 'member';
  for (const name of [...Object.keys(R2_ENV), 'R2_ENDPOINT'])
    delete process.env[name];
  __resetObjectStore();
});

describe('POST /api/media/upload', () => {
  it('gives a Supabase deployment the account-scoped path to upload to', async () => {
    const res = await call({
      bucket: 'chat-media',
      fileName: 'a.png',
      contentType: 'image/png',
      size: 10,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provider).toBe('supabase');
    expect(body.path).toMatch(new RegExp(`^account-${ACCOUNT}/\\d+-a\\.png$`));
    expect(body.mediaUrl).toBe(`/api/media/chat-media/${body.path}`);
    expect(body.uploadUrl).toBeUndefined();
  });

  it('gives an R2 deployment a presigned PUT bound to the type and size', async () => {
    Object.assign(process.env, R2_ENV);
    const res = await call({
      bucket: 'avatars',
      fileName: 'me.jpg',
      contentType: 'image/jpeg',
      size: 2048,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provider).toBe('r2');
    expect(body.path).toMatch(new RegExp(`^${USER}/avatar-\\d+\\.jpg$`));
    const url = new URL(body.uploadUrl);
    expect(url.host).toBe('acct123.r2.cloudflarestorage.com');
    expect(url.pathname).toBe(`/wacrm-media/avatars/${body.path}`);
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'content-length;content-type;host'
    );
    expect(body.headers).toEqual({ 'Content-Type': 'image/jpeg' });
  });

  it('refuses a type the bucket does not take', async () => {
    const res = await call({
      bucket: 'avatars',
      fileName: 'a.pdf',
      contentType: 'application/pdf',
      size: 10,
    });
    expect(res.status).toBe(400);
  });

  it('refuses a file over the bucket limit', async () => {
    const res = await call({
      bucket: 'chat-media',
      fileName: 'a.mp4',
      contentType: 'video/mp4',
      size: 16 * 1024 * 1024 + 1,
    });
    expect(res.status).toBe(400);
  });

  it('refuses unknown buckets and malformed bodies', async () => {
    expect(
      (
        await call({
          bucket: 'secrets',
          fileName: 'a.png',
          contentType: 'image/png',
          size: 1,
        })
      ).status
    ).toBe(400);
    expect((await call({ bucket: 'chat-media' })).status).toBe(400);
  });

  it('fails cleanly when R2 is selected but not configured', async () => {
    process.env.STORAGE_PROVIDER = 'r2';
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call({
      bucket: 'chat-media',
      fileName: 'a.png',
      contentType: 'image/png',
      size: 10,
    });
    expect(res.status).toBe(500);
    errors.mockRestore();
  });

  it('returns 401 without a session', async () => {
    h.session = 'none';
    const res = await call({
      bucket: 'chat-media',
      fileName: 'a.png',
      contentType: 'image/png',
      size: 10,
    });
    expect(res.status).toBe(401);
  });
});
