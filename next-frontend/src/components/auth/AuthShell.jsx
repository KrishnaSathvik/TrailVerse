import LogoMark from '@/components/common/LogoMark';
import Image from 'next/image';
import Link from 'next/link';

/**
 * Frame of every account page: form on the left page edge, photo on the right one
 * from 1000px, one column below that. The title and the form's own title read as
 * one two-tone headline.
 */
export default function AuthShell({
  desktopTitle,
  desktopDescription,
  formTitle,
  formDescription,
  prompt,
  children,
}) {
  return (
    <div className="auth-shell" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <main className="public-shell auth-frame">
        <div className="auth-frame__form">
          <div className="auth-frame__bar">
            <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="TrailVerse home">
              <LogoMark />
              <span className="text-xl font-medium tracking-tighter" style={{ color: 'var(--text-primary)' }}>TrailVerse</span>
            </Link>
            <Link href="/" className="tv-more"><span aria-hidden="true">←</span>Back to home</Link>
          </div>

          <div className="auth-frame__body">
            <h1 className="tv-h1">{desktopTitle}</h1>
            {formTitle && <h2 className="tv-h1 tv-soft">{formTitle}</h2>}
            {desktopDescription && <p className="tv-lead">{desktopDescription}</p>}
            {prompt && <p className="auth-prompt">{prompt}</p>}
            <div className="auth-frame__content">{children}</div>
          </div>
        </div>

        <figure className="auth-frame__photo">
          <div className="tv-pic">
            <Image src="/background8.png" alt="" fill sizes="(max-width: 999px) 1px, 50vw" />
          </div>
          {formDescription && <figcaption>{formDescription}</figcaption>}
        </figure>
      </main>
    </div>
  );
}
