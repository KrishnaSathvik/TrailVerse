import InfoPageHeader from '@/components/info/InfoPageHeader';
import { InfoEnd } from '@/components/info/InfoLayout';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import FAQAccordionClient from './FAQAccordionClient';
import { FAQ_CATEGORIES } from '@/data/faqContent';
import { SUPPORT_EMAIL } from '@/lib/publicEmails';

export const metadata = {
  title: 'FAQ — Trailie, Trip Planning & TrailVerse Features',
  description: 'Answers about TrailVerse and Trailie — outdoor trip planning, 470+ park coverage, weather, community features, and getting started.',
  alternates: {
    canonical: 'https://www.nationalparksexplorerusa.com/faq',
  },
  openGraph: {
    title: 'FAQ — TrailVerse National Parks',
    description: 'Answers about TrailVerse and Trailie — outdoor trip planning, 470+ park coverage, weather, community features, and getting started.',
    url: 'https://www.nationalparksexplorerusa.com/faq',
    siteName: 'TrailVerse',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'FAQ — TrailVerse National Parks',
    description: 'Answers about TrailVerse and Trailie — outdoor trip planning, 470+ park coverage, weather, community features, and getting started.',
  },
};

const faqStructuredData = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_CATEGORIES.flatMap(category => category.questions.map(({ question, answer }) => ({
    '@type': 'Question', name: question,
    acceptedAnswer: { '@type': 'Answer', text: answer },
  }))),
};

export default function FAQPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqStructuredData) }}
      />
      <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
        <Header />

        <main className="info-main">
          <InfoPageHeader
            eyebrow="Help Center"
            icon="MessageSquare"
            iconColor="var(--icon-discovery)"
            title="Frequently Asked Questions"
            soft="Questions"
            description="How TrailVerse works, what your account saves, and what to check before you travel."
          />

          <FAQAccordionClient />

          <InfoEnd
            title="Still have questions?"
            soft="questions?"
            text="Can&apos;t find the answer you&apos;re looking for? Our support team is here to help."
          >
            <a href={`mailto:${SUPPORT_EMAIL}`} className="tv-btn">Contact Support</a>
          </InfoEnd>
        </main>

        <Footer />
      </div>
    </>
  );
}
