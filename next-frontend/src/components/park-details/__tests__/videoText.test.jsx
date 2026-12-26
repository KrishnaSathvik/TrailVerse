import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({ default: () => null }));

import { videoText } from '../ParkMediaTabs';

describe('video text', () => {
  it('keeps the place and drops the camera notes', () => {
    expect(videoText('Location: Norris Junction Copyright Info: Public domain Frame: 1920 x 1080 (30p) Audio: 48000 Hz')).toBe('Norris Junction');
    expect(videoText('Elk graze by the river.')).toBe('Elk graze by the river.');
    expect(videoText(undefined)).toBe('');
  });
});
