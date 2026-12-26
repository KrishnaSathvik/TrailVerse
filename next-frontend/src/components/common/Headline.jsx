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
  // A dash stays with the words before it instead of starting a line.
  const match = text.replace(/ —/g, '\u00a0—').match(/^(.+?(?::|\u00a0—|\?|\.))\s+(.+)$/);
  if (!match) return text;
  return (
    <>
      {match[1]} <span className="tv-soft">{match[2]}</span>
    </>
  );
}
