"use client";

import React, { useState } from 'react';
import { ChevronDown } from '@components/icons';
import { InfoSection } from '@/components/info/InfoLayout';
import { logEvent } from '@/utils/analytics';
import { FAQ_CATEGORIES } from '@/data/faqContent';

export default function FAQAccordionClient() {
  const [openFaqItems, setOpenFaqItems] = useState([]);

  const toggleFaqItem = (id) => {
    const isOpening = !openFaqItems.includes(id);
    if (isOpening) logEvent('FAQ', 'accordion_opened', id);
    setOpenFaqItems((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return FAQ_CATEGORIES.map((category, categoryIndex) => (
    <InfoSection key={category.category} title={category.category} icon={category.icon}>
      {category.questions.map((item, questionIndex) => {
        const uniqueId = `${categoryIndex}-${questionIndex}`;
        const isOpen = openFaqItems.includes(uniqueId);

        return (
          <div key={uniqueId} className="info-q">
            <button
              onClick={() => toggleFaqItem(uniqueId)}
              aria-expanded={isOpen}
              aria-controls={`faq-answer-${uniqueId}`}
              id={`faq-question-${uniqueId}`}
            >
              {item.question}
              <ChevronDown className="h-5 w-5" />
            </button>
            <div id={`faq-answer-${uniqueId}`} role="region" aria-labelledby={`faq-question-${uniqueId}`} hidden={!isOpen}>
              <div className="info-q__answer info-text">{item.answer}</div>
            </div>
          </div>
        );
      })}
    </InfoSection>
  ));
}
