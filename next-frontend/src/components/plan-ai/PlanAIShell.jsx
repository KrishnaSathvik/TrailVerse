'use client';

import LoadingSpinner from '@components/common/LoadingSpinner';
import Header from '@components/common/Header';

/**
 * Shared Plan AI page chrome — chat-first layout with contextual sub-header.
 * The document is the only scroller; the conversation flows with the page.
 */
export default function PlanAIShell({
  title = 'Trailie',
  subtitle,
  showSubHeader = true,
  headerActions,
  loadingMessage,
  children,
}) {
  const showChromeBar = showSubHeader || headerActions;

  return (
    <div
      className="plan-ai-shell min-h-dvh flex flex-col"
      style={{ background: 'var(--bg-primary)' }}
    >
      <Header />
      <main className="relative flex flex-1 flex-col">
        {showChromeBar && (
          <section
            className="relative z-30 shrink-0 border-b py-2 sm:py-4"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg-primary)',
            }}
          >
            <div className="public-shell flex items-center justify-between gap-3 sm:gap-5">
              {showSubHeader ? (
                <div className="min-w-0 flex-1">
                  {title && title !== 'Trailie' ? (
                    <p
                      className="mb-0 text-sm font-medium sm:mb-0.5"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      Trailie
                    </p>
                  ) : null}
                  {title ? (
                    <h1
                      className="truncate text-lg font-medium leading-tight tracking-[-0.03em] sm:text-2xl"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {title}
                    </h1>
                  ) : null}
                  {subtitle ? (
                    <p
                      className="mt-0.5 line-clamp-1 text-sm leading-snug"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {subtitle}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex-1" aria-hidden="true" />
              )}
              {headerActions ? (
                <div className="flex shrink-0 items-center">{headerActions}</div>
              ) : null}
            </div>
          </section>
        )}

        <div className="public-full relative z-10 flex flex-1 flex-col">
          {children ?? (
            loadingMessage ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4">
                <LoadingSpinner size="md" text={loadingMessage} />
              </div>
            ) : null
          )}
        </div>
      </main>
    </div>
  );
}
