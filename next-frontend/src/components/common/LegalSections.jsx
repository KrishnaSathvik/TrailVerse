import { InfoChapters } from '@/components/info/InfoLayout';

/** Numbered legal sections with their contents list. `children` follow in the same column. */
export default function LegalSections({ sections, children }) {
  return (
    <InfoChapters className="info-legal" contents={sections.map(({ id, title }) => ({ id, title }))}>
      {sections.map((section, index) => (
        <section key={section.id} id={section.id} className="info-chapter">
          <h2 className="info-h2">{index + 1}. {section.title}</h2>
          <div className="info-text">{section.content}</div>
        </section>
      ))}
      {children}
    </InfoChapters>
  );
}
