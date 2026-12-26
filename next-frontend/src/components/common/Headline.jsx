/** Separators that split an existing title into a black and a gray half. */
const SPLIT = /^(.+?(?::| —|\?|\.))\s+(.+)$/;

/**
 * Two-tone headline text. The words never change, only their color:
 * `soft` names the ending shown in gray, or the title is split at its own colon,
 * dash or first sentence. Titles without either stay in one color.
 */
export default function Headline({ text, soft }) {
  if (typeof text !== 'string') return text ?? null;
  if (soft && text.endsWith(soft) && soft.length < text.length) {
    return (
      <>
        {text.slice(0, -soft.length)}
        <span className="tv-soft">{soft}</span>
      </>
    );
  }
  const match = text.match(SPLIT);
  if (!match) return text;
  return (
    <>
      {match[1]} <span className="tv-soft">{match[2]}</span>
    </>
  );
}
