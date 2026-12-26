import { describe, expect, it } from 'vitest';
import { applyLiveTranscriptEvent, attachSources, sourcesFrom } from '../voiceLiveTranscript';

const said = (role, delta, start_ms, end_ms) => ({
  type: role === 'user' ? 'session.input_transcript.delta' : 'session.output_transcript.delta', delta, start_ms, end_ms,
});
const play = (events) => events.reduce((turns, event) => applyLiveTranscriptEvent(turns, event, 1), []);
const read = (turns) => turns.map((t) => `${t.role}: ${t.text}`);

describe('GPT-Live transcript', () => {
  it('puts a late question above the answer it belongs to', () => {
    const turns = play([
      said('assistant', 'Zion is dry', 5000, 5800),
      said('user', 'What is the weather at Zion?', 1000, 3000),
      said('assistant', ' through Monday.', 5800, 6900),
    ]);
    expect(read(turns)).toEqual(['user: What is the weather at Zion?', 'assistant: Zion is dry through Monday.']);
    expect(turns[1].marks.map((m) => [m.at, m.ms])).toEqual([[0, 5000], [11, 5800]]);
  });

  it('keeps an interruption between the two answers', () => {
    expect(read(play([
      said('user', 'Tell me about Zion.', 0, 1500),
      said('assistant', 'Zion is a canyon', 2000, 3500),
      said('user', 'Wait, what about Arches?', 3600, 5000),
      said('assistant', 'Arches has', 6000, 6500),
      said('assistant', ' red rock.', 6500, 7000),
    ]))).toEqual([
      'user: Tell me about Zion.', 'assistant: Zion is a canyon', 'user: Wait, what about Arches?', 'assistant: Arches has red rock.',
    ]);
  });

  it('does not cut an answer in two for a short remark', () => {
    expect(read(play([
      said('assistant', 'Take the shuttle', 1000, 2000),
      said('user', 'Mm-hm', 1900, 2100),
      said('assistant', ' from Springdale.', 2200, 3000),
    ]))).toEqual(['assistant: Take the shuttle from Springdale.', 'user: Mm-hm']);
  });

  it('ignores everything else', () => {
    const turns = [];
    expect(applyLiveTranscriptEvent(turns, { type: 'session.started' })).toBe(turns);
    expect(applyLiveTranscriptEvent(turns, said('user', '', 0, 1))).toBe(turns);
    expect(applyLiveTranscriptEvent(turns, null)).toBe(turns);
  });
});

describe('web sources', () => {
  const item = {
    type: 'message',
    content: [{
      annotations: [
        { type: 'url_citation', url: 'https://www.nps.gov/zion/a' },
        { type: 'url_citation', url: 'https://www.nps.gov/zion/b' },
        { type: 'url_citation', url: 'http://plain.example/' },
        { type: 'url_citation', url: 'javascript:alert(1)' },
        { type: 'file_citation', url: 'https://file.example/' },
        { type: 'url_citation', url: 'https://weather.gov/slc' },
      ],
    }],
  };

  it('names each site once and only links to secure web pages', () => {
    expect(sourcesFrom(item)).toEqual([
      { site: 'nps.gov', url: 'https://www.nps.gov/zion/a' },
      { site: 'weather.gov', url: 'https://weather.gov/slc' },
    ]);
    expect(sourcesFrom({ type: 'mcp_call' })).toEqual([]);
  });

  it('waits for the answer before showing them', () => {
    const sources = sourcesFrom(item);
    expect(attachSources([{ role: 'user', text: 'Hi' }], sources)).toBeNull();
    expect(attachSources([{ role: 'assistant', text: 'Hi' }], sources)[0].sources).toHaveLength(2);
  });
});
