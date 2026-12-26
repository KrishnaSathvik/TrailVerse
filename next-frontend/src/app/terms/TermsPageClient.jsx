import InfoPageHeader from '@/components/info/InfoPageHeader';
import LegalSections from '@/components/common/LegalSections';
import { SUPPORT_EMAIL } from '@/lib/publicEmails';



export default function TermsPageContent() {
  const sections = [
    {
      id: "acceptance",
      title: "Acceptance of Terms",
      content: (
        <>
          <p>
            By accessing TrailVerse, you accept and agree to these Terms of Service and our Privacy Policy. 
            If you do not agree, please do not use our platform.
          </p>
          <p>
            TrailVerse helps users explore, plan, and discover America&apos;s 470+ parks and sites through 
            Smart trip planning, real-time weather, interactive maps, and community-driven content.
          </p>
        </>
      )
    },
    {
      id: "license",
      title: "Use License",
      content: (
        <>
          <p>
            We grant you a personal, non-exclusive, non-transferable license to use TrailVerse for personal, 
            non-commercial purposes. You may NOT:
          </p>
          <ul>
            <li>Use the platform for commercial purposes without written consent</li>
            <li>Copy, modify, or create derivative works</li>
            <li>Use unauthorized bots or scrapers to access or collect data; the provided ChatGPT app and MCP connector are permitted within their published access and usage limits</li>
            <li>Reverse engineer or decompile any software</li>
            <li>Remove copyright or proprietary notices</li>
          </ul>
        </>
      )
    },
    {
      id: "accounts",
      title: "User Accounts",
      content: (
        <>
          <p>When creating an account, you agree to:</p>
          <ul>
            <li>Provide accurate and current information</li>
            <li>Maintain password security and accept risks of unauthorized access</li>
            <li>Notify us immediately of any security breaches</li>
            <li>Be responsible for all account activities</li>
          </ul>
          <p>
            You must be at least 13 years old. Users under 18 need parental consent.
          </p>
        </>
      )
    },
    {
      id: "ai-services",
      title: "AI Services Disclaimer",
      content: (
        <>
          <p>
            AI-generated trip recommendations are suggestions only. You acknowledge that:
          </p>
          <ul>
            <li>AI itineraries and recommendations should be verified before use</li>
            <li>Weather, trail conditions, and park information can change rapidly</li>
            <li>You are solely responsible for your safety and preparedness when visiting parks</li>
            <li>TrailVerse is not responsible for outdoor activities, travel decisions, or incidents during trips</li>
            <li>Always verify critical information with the National Park Service or the relevant destination authority</li>
          </ul>
        </>
      )
    },
    {
      id: "access-sharing",
      title: "Access, Connected Apps & Sharing",
      content: (
        <>
          <p>These terms cover TrailVerse website features, Trailie text and voice planning, and our tools accessed through ChatGPT or Claude. Guest allowances, rate limits, data coverage, and host-app availability can differ. A free TrailVerse account does not include a third-party subscription.</p>
          <p>Our planning tools provide information and suggestions; they do not make reservations, purchase permits, or guarantee availability. Connected-app conversations do not automatically sync to website trip history.</p>
          <p>A public trip link exposes the shared itinerary and conversation to anyone with the link. Review it before sharing. Reviews and approved testimonials are public. See the Privacy Policy for processing, retention, and account deletion details.</p>
          <p>Installing the web app does not make all features available offline. Download a plan before travel; chat, account requests, and current conditions require internet access.</p>
        </>
      )
    },
    {
      id: "content",
      title: "User Content & Reviews",
      content: (
        <>
          <p>When posting reviews, comments, or content, you:</p>
          <ul>
            <li>Grant TrailVerse a worldwide, royalty-free license to use and display your content</li>
            <li>Represent that you own or have rights to all content and images</li>
            <li>Agree to post honest reviews based on actual experiences</li>
            <li>Will not post false, misleading, spam, or harmful content</li>
          </ul>
          
          <h3 className="tv-h3">Image Upload Policy</h3>
          <ul>
            <li>Upload up to 5 images per park review (JPEG, PNG, GIF, WebP, max 10MB each)</li>
            <li>Images are automatically optimized and converted to WebP</li>
            <li>You must own rights to all uploaded images</li>
            <li>Images must be appropriate and relevant to the park</li>
          </ul>

          <h3 className="tv-h3">Comments & Community</h3>
          <ul>
            <li>Blog comments support nested replies, likes, and edits</li>
            <li>Respectful and constructive engagement is required</li>
            <li>Testimonials are subject to admin moderation before display</li>
            <li>We reserve the right to remove inappropriate content without notice</li>
          </ul>
        </>
      )
    },
    {
      id: "prohibited",
      title: "Prohibited Uses",
      content: (
        <>
          <p>You may not use TrailVerse to:</p>
          <ul>
            <li>Violate any laws or regulations</li>
            <li>Infringe intellectual property rights</li>
            <li>Harass, abuse, or harm others</li>
            <li>Submit false or fraudulent information</li>
            <li>Distribute malware or harmful code</li>
            <li>Interfere with platform operations</li>
            <li>Impersonate others or collect user data without consent</li>
          </ul>
        </>
      )
    },
    {
      id: "third-party",
      title: "Third-Party Services",
      content: (
        <>
          <p>TrailVerse integrates with third-party services:</p>
          <div className="info-rows">
            <p className="info-row block">
              <strong>Google:</strong> Maps and Analytics where configured; map services may also use MapTiler. These providers have their own terms and privacy policies.
            </p>
            <p className="info-row block">
              <strong>AI:</strong> OpenAI processes current website planning requests and voice audio. Anthropic may process requests through other configured AI features. Requests are not guaranteed to be anonymous; their terms and privacy policies also apply.
            </p>
            <p className="info-row block">
              <strong>APIs:</strong> National Park Service API, OpenWeather API (public data, subject to their terms)
            </p>
          </div>
          <p>
            These services have their own terms and privacy policies. TrailVerse is not responsible for third-party content or services.
          </p>
        </>
      )
    },
    {
      id: "limitation",
      title: "Limitation of Liability",
      content: (
        <>
          <p>
            TrailVerse is provided &quot;as is&quot; without warranties of any kind. We are not liable for:
          </p>
          <ul>
            <li>Outdoor activities, injuries, or accidents during park visits</li>
            <li>Accuracy of AI recommendations, weather data, or park information</li>
            <li>Service interruptions, errors, or data loss</li>
            <li>Decisions made based on platform content</li>
            <li>Third-party service failures or issues</li>
          </ul>
          <p>
            Maximum liability is limited to the amount you paid for TrailVerse services (currently free).
          </p>
        </>
      )
    },
    {
      id: "intellectual",
      title: "Intellectual Property",
      content: (
        <>
          <p>
            The TrailVerse platform, including design, features, content, and technology, is protected by copyright 
            and intellectual property laws. The TrailVerse name, logo, and marks are trademarks and may not be used without permission.
          </p>
        </>
      )
    },
    {
      id: "changes",
      title: "Changes to Terms",
      content: (
        <>
          <p>
            We may update these Terms periodically. Changes will be posted here.
            Please review the updated terms when posted. Continued use after changes constitutes acceptance.
          </p>
        </>
      )
    },
    {
      id: "contact",
      title: "Contact & Support",
      content: (
        <>
          <p>Questions about these Terms?</p>
          <p>
            <strong>Email:</strong>{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`}>
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p>
            <strong>Website:</strong>{' '}
            <a href="https://www.nationalparksexplorerusa.com" 
               target="_blank"
               rel="noopener noreferrer">
              www.nationalparksexplorerusa.com
            </a>
          </p>
        </>
      )
    }
  ];

  return (
    <main className="info-main">
      <InfoPageHeader
        eyebrow="Legal"
        icon="Shield"
        iconColor="var(--icon-discovery)"
        title="Terms of Service"
        soft="of Service"
        description="Please read these terms carefully before using TrailVerse."
      />

      <LegalSections sections={sections}>
        <section className="info-chapter tv-panel">
          <h3 className="tv-h3 mb-3 !mt-0">Important Safety Notice</h3>
          <div className="info-text">
            <p>
              National Parks can be dangerous. Always check official NPS websites for current conditions,
              closures, and safety warnings before your trip. Our AI recommendations and weather data are helpful
              guides but not substitutes for official information and proper preparation.
            </p>
            <p>
              You are solely responsible for your safety, decisions, and preparedness when visiting parks.
              TrailVerse provides information to help plan trips but cannot guarantee accuracy or safety.
            </p>
          </div>
        </section>

        <section className="info-chapter">
          <h2 className="info-h2">Questions About Terms?</h2>
          <p className="info-lead">Need clarification on our terms? We&apos;re here to help.</p>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="tv-btn">Contact Us</a>
        </section>
      </LegalSections>
    </main>
  );
}
