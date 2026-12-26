import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import PageTop from '@/components/common/PageTop';
import DemoFlow from '@/components/trailie-demo/DemoFlow';
import TrailieDemoClient from './TrailieDemoClient';

export default function TrailieDemoPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <main>
        <PageTop
          title="See how Trailie plans in real conversations."
          soft="in real conversations."
          description="Explore five real Trailie conversations: choosing a park, a road trip through Zion and Bryce, wildlife in Yellowstone, changing one day on St. John, and Chicago in December. These are recorded answers. Try your own trip when you’re ready."
        />

        <section className="public-shell">
          <DemoFlow />
        </section>

        <section className="public-shell tv-section">
          <TrailieDemoClient />
        </section>
      </main>

      <Footer />
    </div>
  );
}
