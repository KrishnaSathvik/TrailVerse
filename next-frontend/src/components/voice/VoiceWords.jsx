import { splitPhrases } from '@/lib/voicePhrases';

/** What Trailie said. Each phrase fades in once, as it is spoken; nothing on screen moves or changes. */
export default function VoiceWords({ text, sources = [] }) {
  return (
    <>
      <p>
        {splitPhrases(text).map((phrase, index) => (
          <span key={index} className="trailie-voice-phrase">{phrase}</span>
        ))}
      </p>
      {sources.length ? (
        <p className="trailie-voice-sources">
          From{' '}
          {sources.map(({ site, url }, index) => (
            <span key={site}>
              {index ? ', ' : ''}
              <a href={url} target="_blank" rel="noopener noreferrer nofollow">{site}</a>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}
