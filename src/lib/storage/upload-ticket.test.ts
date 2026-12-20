import { describe, expect, it } from 'vitest';
import { uploadPath } from './upload-ticket';

const ids = {
  accountId: '11111111-2222-3333-4444-555555555555',
  userId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
};

describe('uploadPath', () => {
  it('puts account media under account-<id>', () => {
    expect(uploadPath('chat-media', 'Photo 1.PNG', ids, 1700000000000)).toBe(
      `account-${ids.accountId}/1700000000000-Photo_1.png`
    );
  });

  it("puts avatars under the user's own folder", () => {
    expect(uploadPath('avatars', 'me.JPG', ids, 1700000000000)).toBe(
      `${ids.userId}/avatar-1700000000000.jpg`
    );
    expect(uploadPath('avatars', 'noext', ids, 1)).toBe(
      `${ids.userId}/avatar-1.png`
    );
    expect(uploadPath('avatars', 'x.p/../', ids, 1)).toBe(
      `${ids.userId}/avatar-1.png`
    );
  });
});
