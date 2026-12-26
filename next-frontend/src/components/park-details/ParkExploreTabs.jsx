import React, { useEffect, useRef } from 'react';
import { ChevronRight } from '@components/icons';
import { useSwipeHint } from '@/hooks/useSwipeHint';

export default function ParkExploreTabs({
  tabs,
  activeTab,
  onTabChange,
  sectionLabel = 'Explore this park',
  ariaLabel = 'Park detail sections',
  onKeyDown,
  getTabId,
  getAriaControls,
  alertCount = 0,
  permitCount = 0,
  reviewCount = 0,
  showParkBadges = true,
  gridClassName = 'park-tabs__row',
  className = 'park-tabs',
  showSwipeNote = false,
}) {
  const rowRef = useRef(null);
  useSwipeHint(rowRef);

  // Where the buttons are one swipeable row, bring the open section's button into view.
  // A row someone already swiped while the page was loading stays where they left it,
  // or their tap would land on another button.
  const shownTab = useRef(null);
  useEffect(() => {
    const row = rowRef.current;
    const firstRun = shownTab.current === null;
    if (shownTab.current === activeTab) return;
    shownTab.current = activeTab;
    if (firstRun && row?.scrollLeft > 0) return;
    const button = row?.querySelector('[aria-selected="true"]');
    if (!button || row.scrollWidth <= row.clientWidth) return;
    const offset = button.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += offset - (row.clientWidth - button.offsetWidth) / 2;
  }, [activeTab]);

  const badgeFor = (tabId) => {
    if (!showParkBadges) return null;
    if (tabId === 'alerts' && alertCount > 0) return { text: alertCount, alert: true };
    if (tabId === 'permits' && permitCount > 0) return { text: permitCount };
    if (tabId === 'reviews') return { text: reviewCount > 0 ? reviewCount : 'Add review' };
    return null;
  };

  return (
    <>
    {/* Phones and tablets: says in words that the row below moves */}
    {showSwipeNote && <p className="park-tabs-note" aria-hidden="true">Swipe to see all {tabs.length} sections</p>}
    <div className={className} data-park-explore-tabs>
      <p className="sr-only">{sectionLabel}</p>
      <div
        ref={rowRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={gridClassName}
      >
        {tabs.map((tab, index) => {
          const Icon = tab.icon;
          const isActive = Boolean(activeTab) && activeTab === tab.id;
          const noTabSelected = !activeTab;
          const badge = badgeFor(tab.id);

          return (
            <button
              key={tab.id}
              data-tab-id={tab.id}
              onClick={() => onTabChange(tab.id)}
              type="button"
              role="tab"
              aria-selected={isActive}
              id={getTabId ? getTabId(tab) : undefined}
              aria-controls={getAriaControls ? getAriaControls(tab) : undefined}
              tabIndex={noTabSelected ? (index === 0 ? 0 : -1) : (isActive ? 0 : -1)}
              className="tv-chip"
            >
              {Icon && <Icon aria-hidden style={{ color: isActive ? 'currentColor' : (tab.iconColor || 'currentColor') }} />}
              <span>{tab.label}</span>
              {badge && (
                <span className={`park-tab__count ${badge.alert ? 'park-tab__count--alert' : ''}`.trim()}>
                  {badge.text}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {/* A shortcut for touch and mouse; the keyboard already moves through the tabs */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="park-tabs__next"
        onClick={() => {
          const row = rowRef.current;
          row?.scrollBy({ left: row.clientWidth * 0.75, behavior: 'smooth' });
        }}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
    </>
  );
}
