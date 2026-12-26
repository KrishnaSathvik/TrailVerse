import { describe, expect, it } from 'vitest';
import {
  getSuggestedPrompts,
  getToolLabel,
  getVoiceErrorText,
  getVoiceStatusText,
} from '../voiceStatusCopy';

describe('voiceStatusCopy', () => {
  it('labels park tool calls clearly', () => {
    expect(getToolLabel('get_park_details')).toMatch(/Checking park/i);
    expect(getToolLabel('compare_parks')).toBe('Comparing parks');
  });

  it('reports muted and listening states via activity deriver', () => {
    expect(
      getVoiceStatusText({
        status: 'connected',
        userMuted: true,
      })
    ).toBe('Microphone muted');
    expect(
      getVoiceStatusText({
        status: 'connected',
        userMuted: false,
      })
    ).toBe('Listening');
    expect(
      getVoiceStatusText({
        status: 'listening',
        userMuted: false,
      })
    ).toBe('Hearing you');
  });

  it('returns park-aware suggestions', () => {
    expect(getSuggestedPrompts({ parkCode: 'zion' })[0]).toMatch(/not miss/i);
    expect(getSuggestedPrompts({ pagePath: '/events' })[0]).toMatch(/Events/i);
  });

  it('explains problems in plain words, never the raw message', () => {
    expect(getVoiceErrorText('Microphone permission denied. Allow mic access to talk to Trailie.')).toMatch(/microphone is blocked/i);
    expect(getVoiceErrorText('Voice session ended after inactivity. Tap Retry to reconnect.')).toMatch(/quiet for a while/i);
    expect(getVoiceErrorText('Rate limit exceeded. Voice sessions are limited to 10 per hour.')).toMatch(/calls allowed in an hour/i);
    expect(getVoiceErrorText('Failed to create session (503)')).toMatch(/can’t connect right now/i);
    expect(getVoiceErrorText('Call ended')).toMatch(/call ended/i);
    expect(getVoiceErrorText('Time limit reached')).toMatch(/time limit/i);
    expect(getVoiceErrorText('server_error', { stopped: false })).toMatch(/ask again/i);
  });
});
