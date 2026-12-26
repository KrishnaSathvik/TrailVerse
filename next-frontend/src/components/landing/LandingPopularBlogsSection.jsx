import Link from 'next/link';
import IconGlyph from '@/components/common/IconGlyph';
import Headline from '@/components/common/Headline';
import PhotoCard from '@/components/common/PhotoCard';
import BlogViewCount from '@/components/blog/BlogViewCount';
import { LANDING_SECTION } from '@/lib/landingLayout';
import { blogCategoryLabel } from '@/lib/blogCategories';

function formatCategory(category) {
  if (!category) return 'Blog';
  return blogCategoryLabel(category);
}

export default function LandingPopularBlogsSection({ posts = [] }) {
  if (!posts.length) {
    return null;
  }

  return (
    <section className={LANDING_SECTION}>
      <div className="tv-head">
        <h2 className="tv-h2">
          Most-read{' '}<br />
          <span className="tv-soft">park guides.</span>
        </h2>
        <Link href="/blog" className="tv-more">
          View all posts
          <IconGlyph name="ArrowRight" className="h-4 w-4" />
        </Link>
      </div>

      <div className="tv-grid">
        {posts.map((post) => (
          <Link key={post._id || post.slug} href={`/blog/${post.slug}`} className="block">
            <PhotoCard
              src={post.featuredImage}
              alt=""
              title={<Headline text={post.title} />}
              text={post.excerpt}
              ratio="16 / 9"
              sizes="(max-width: 640px) 100vw, 50vw"
              meta={
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <IconGlyph name="Bookmark" className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} />
                    {formatCategory(post.category)}
                  </span>
                  {post.readTime ? (
                    <span className="inline-flex items-center gap-1.5">
                      <IconGlyph name="Clock" className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} />
                      {post.readTime} min read
                    </span>
                  ) : null}
                  <BlogViewCount views={post.views} />
                </>
              }
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
