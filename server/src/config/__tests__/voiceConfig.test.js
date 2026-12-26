const {
  engineFor,
  getLiveVoiceConfig,
  getVoiceConfig,
  resolveVoiceRealtimeModel,
  resolveVoiceName,
  resolveVoiceBargeIn,
} = require('../voiceConfig');

describe('voiceConfig', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('defaults to gpt-realtime-2.1 and marin', () => {
    delete process.env.VOICE_REALTIME_MODEL;
    delete process.env.VOICE_NAME;
    delete process.env.VOICE_BARGE_IN;
    const cfg = getVoiceConfig();
    expect(cfg.model).toBe('gpt-realtime-2.1');
    expect(cfg.voice).toBe('marin');
    expect(cfg.bargeIn).toBe(false);
    expect(cfg.reasoningEffort).toBe('low');
  });

  it('rejects unsupported voices and falls back to marin', () => {
    process.env.VOICE_NAME = 'cedar';
    expect(resolveVoiceName()).toBe('marin');
  });

  it('allows configured realtime models', () => {
    process.env.VOICE_REALTIME_MODEL = 'gpt-realtime-2.1-mini';
    expect(resolveVoiceRealtimeModel()).toBe('gpt-realtime-2.1-mini');
  });

  it('enables barge-in only when VOICE_BARGE_IN=true', () => {
    process.env.VOICE_BARGE_IN = 'true';
    expect(resolveVoiceBargeIn()).toBe(true);
    process.env.VOICE_BARGE_IN = 'false';
    expect(resolveVoiceBargeIn()).toBe(false);
  });

  describe('engine', () => {
    it('by default only admins get the new engine', () => {
      delete process.env.VOICE_ENGINE;
      expect(engineFor({ isAdmin: true })).toBe('live');
      expect(engineFor({ isAdmin: false })).toBe('realtime');
      expect(engineFor()).toBe('realtime');
    });

    it('VOICE_ENGINE turns it on for everyone or off for everyone', () => {
      process.env.VOICE_ENGINE = 'live';
      expect(engineFor({ isAdmin: false })).toBe('live');
      process.env.VOICE_ENGINE = 'realtime';
      expect(engineFor({ isAdmin: true })).toBe('realtime');
    });

    it('a typo never turns the new engine on for visitors', () => {
      process.env.VOICE_ENGINE = 'yes';
      expect(engineFor({ isAdmin: false })).toBe('realtime');
    });

    it('a caller can ask for the backup', () => {
      process.env.VOICE_ENGINE = 'live';
      expect(engineFor({ backup: true })).toBe('realtime');
    });

    it('defaults to GPT-Live-1.2 and refuses unknown models', () => {
      delete process.env.VOICE_LIVE_MODEL;
      expect(getLiveVoiceConfig().model).toBe('gpt-live-1.2');
      process.env.VOICE_LIVE_MODEL = 'gpt-live-1';
      expect(getLiveVoiceConfig().model).toBe('gpt-live-1.2');
    });
  });
});
