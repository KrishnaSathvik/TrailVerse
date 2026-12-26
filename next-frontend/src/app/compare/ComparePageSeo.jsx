import PageTop from '@/components/common/PageTop';

export function ComparePageTop() {
  return (
    <PageTop
      title="Compare Parks & Sites"
      soft="& Sites"
      description="Compare up to four parks side by side — fees, parking, weather, crowds, and activities to help you choose your next adventure."
    />
  );
}

/** Explainer under the comparison. Targets "compare entrance fees parking amenities" queries. */
export function CompareExplainer() {
  return (
    <section className="public-shell cmp-why">
      <p className="cmp-why__short">
        Compare entrance fees, NPS parking lots, crowd levels, weather, and facilities across parks and sites.
      </p>
      <div>
        <h2>Entrance Fees &amp; Parking</h2>
        <p>
          See entrance fees, parking costs, and pass options for each park before you buy. Compare included amenities across up to four parks at once.
        </p>
      </div>
      <div>
        <h2>Crowds &amp; Best Times</h2>
        <p>
          See how busy each national park usually is this month, and the best months for fewer people, from National Park Service visitor numbers.
        </p>
      </div>
      <div>
        <h2>Activities &amp; Facilities</h2>
        <p>
          Compare hiking trails, campgrounds, lodging, visitor centers, and accessibility features side by side for any park or site.
        </p>
      </div>
    </section>
  );
}
