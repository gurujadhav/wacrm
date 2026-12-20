import { describe, expect, it } from 'vitest';
import { checkBucketRules } from './bucket-rules';

describe('checkBucketRules', () => {
  it('accepts what each Supabase bucket accepts', () => {
    expect(checkBucketRules('avatars', 'image/gif', 1000)).toBe('ok');
    expect(
      checkBucketRules('flow-media', 'application/pdf', 16 * 1024 * 1024)
    ).toBe('ok');
    expect(checkBucketRules('chat-media', 'audio/ogg; codecs=opus', 5000)).toBe(
      'ok'
    );
    expect(checkBucketRules('chat-media', 'video/quicktime', 5000)).toBe('ok');
  });

  it('refuses other types and sizes', () => {
    expect(checkBucketRules('avatars', 'application/pdf', 1000)).toBe('type');
    expect(checkBucketRules('flow-media', 'audio/ogg', 1000)).toBe('type');
    expect(checkBucketRules('chat-media', '', 1000)).toBe('type');
    expect(checkBucketRules('avatars', 'image/png', 2 * 1024 * 1024 + 1)).toBe(
      'size'
    );
    expect(checkBucketRules('chat-media', 'image/png', 0)).toBe('size');
  });
});
