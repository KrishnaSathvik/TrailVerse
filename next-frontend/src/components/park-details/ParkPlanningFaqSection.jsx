'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from '@components/icons';
import { logCtaClick } from '@/utils/analytics';
import { buildFaqIntroCopy } from '@/lib/planningFaqTabs';
import { parseParkTabHref } from '@/lib/parkTabNavigation';
import { hrefWithFrom, rememberReturnPath } from '@/lib/returnNavigation';

export default function ParkPlanningFaqSection({
  faqItems = [],
  parkCode,
  parkName,
  parkSlug,
  faqTabContext = {},
  onTabNavigate,
}) {
  const [openIndex, setOpenIndex] = useState(0);
  const shortName = parkName?.replace(/ National Park.*$/i, '') || 'this park';

  if (!faqItems.length) return null;

  const introCopy = buildFaqIntroCopy(faqTabContext);

  const toggle = (index, question) => {
    setOpenIndex((prev) => (prev === index ? -1 : index));
    logCtaClick({
      ctaId: 'park_faq_toggle',
      label: question,
      surface: 'park_planning_faq',
      parkCode,
    });
  };

  return (
    <div aria-labelledby="park-planning-faq-heading">
      <h2 id="park-planning-faq-heading" className="tv-h2 park-h2">
        Planning {shortName}
      </h2>
      <p className="park-text mb-6">{introCopy}</p>

      <div>
        {faqItems.map((item, index) => {
          const isOpen = openIndex === index;
          return (
            <div key={item.q}>
              <button
                type="button"
                onClick={() => toggle(index, item.q)}
                className="park-fold"
                aria-expanded={isOpen}
              >
                <span>{item.q}</span>
                <ChevronDown aria-hidden />
              </button>
              {isOpen && (
                <div className="park-fold__body">
                  <p>{item.a}</p>
                  {item.href ? (
                    (() => {
                      const tabId = parkSlug && onTabNavigate
                        ? parseParkTabHref(item.href, parkSlug)
                        : null;

                      if (tabId && onTabNavigate) {
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              logCtaClick({
                                ctaId: 'park_faq_link',
                                label: item.q,
                                surface: 'park_planning_faq',
                                destination: item.href,
                                parkCode,
                              });
                              onTabNavigate(tabId);
                            }}
                            className="tv-more text-left"
                          >
                            {item.linkLabel || 'Learn more →'}
                          </button>
                        );
                      }

                      if (/^https?:\/\//i.test(item.href)) {
                        return (
                          <a
                            href={item.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => logCtaClick({
                              ctaId: 'park_faq_link',
                              label: item.q,
                              surface: 'park_planning_faq',
                              destination: item.href,
                              parkCode,
                            })}
                            className="tv-more"
                          >
                            {item.linkLabel || 'Learn more →'}
                          </a>
                        );
                      }

                      return (
                        <Link
                          href={item.href}
                          onClick={() => {
                            if (item.returnFrom) rememberReturnPath(item.href, item.returnFrom);
                            logCtaClick({
                              ctaId: 'park_faq_link',
                              label: item.q,
                              surface: 'park_planning_faq',
                              // Same destination string as before the clean link.
                              destination: item.returnFrom ? hrefWithFrom(item.href, item.returnFrom) : item.href,
                              parkCode,
                            });
                          }}
                          className="tv-more"
                        >
                          {item.linkLabel || 'Learn more →'}
                        </Link>
                      );
                    })()
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
