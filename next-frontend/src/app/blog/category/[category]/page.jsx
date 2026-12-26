import { notFound } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import PageTop from '@/components/common/PageTop';
import NewsletterWidget from '@/components/blog/NewsletterWidget';
import BlogCard from '@/components/blog/BlogCard';
import BlogCategoryNav from '@/components/blog/BlogCategoryNav';
import { BLOG_CATEGORIES, mapBlogNavCategories } from '@/lib/blogCategories';
import { getBlogCategoriesServer, getBlogPostsServer } from '@/lib/blogApi';

const CATEGORIES = BLOG_CATEGORIES;

async function getPostsByCategory(categorySlug) {
  const result = await getBlogPostsServer({ category: categorySlug, limit: 50, page: 1 });
  return result.data || [];
}

export async function generateStaticParams() {
  return Object.keys(CATEGORIES).map(category => ({ category }));
}

export async function generateMetadata({ params }) {
  const { category } = await params;
  const cat = CATEGORIES[category];
  if (!cat) return { title: '404 - Page Not Found | TrailVerse' };

  return {
    title: `${cat.name} — National Park Articles | TrailVerse Blog`,
    description: cat.description,
    alternates: {
      canonical: `https://www.nationalparksexplorerusa.com/blog/category/${category}`,
    },
    openGraph: {
      title: `${cat.name} — TrailVerse Blog`,
      description: cat.description,
      url: `https://www.nationalparksexplorerusa.com/blog/category/${category}`,
      siteName: 'TrailVerse',
      type: 'website',
    },
  };
}

export default async function BlogCategoryPage({ params }) {
  const { category } = await params;
  const cat = CATEGORIES[category];
  if (!cat) notFound();

  const [posts, categoriesData] = await Promise.all([
    getPostsByCategory(category),
    getBlogCategoriesServer(),
  ]);

  const navCategories = [
    { id: 'all', label: 'Blog Home' },
    ...mapBlogNavCategories(categoriesData.data),
  ];

  // CollectionPage schema
  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${cat.name} — TrailVerse Blog`,
    description: cat.description,
    url: `https://www.nationalparksexplorerusa.com/blog/category/${category}`,
    hasPart: posts.map(post => ({
      '@type': 'BlogPosting',
      headline: post.title,
      url: `https://www.nationalparksexplorerusa.com/blog/${post.slug}`,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }}
      />
      <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
        <Header />
        <main>
          <PageTop
            back={(
              <nav aria-label="Breadcrumb" className="article-crumbs">
                <Link href="/">Home</Link>
                <span aria-hidden="true">/</span>
                <Link href="/blog">Blog</Link>
                <span aria-hidden="true">/</span>
                <span style={{ color: 'var(--text-primary)' }}>{cat.name}</span>
              </nav>
            )}
            title={cat.name}
            description={cat.description}
          >
            <p className="mt-3 text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
              {posts.length} {posts.length === 1 ? 'article' : 'articles'}
            </p>
          </PageTop>

          <div className="public-shell pb-16">
            <BlogCategoryNav categories={navCategories} activeId={category} />

            {posts.length === 0 ? (
              <div className="py-12">
                <p className="mb-6 text-lg" style={{ color: 'var(--text-secondary)' }}>
                  No articles in this category yet — check back soon.
                </p>
                <Link href="/blog" className="tv-btn tv-btn--go">Browse all articles</Link>
              </div>
            ) : (
              <div className="tv-grid tv-grid--3 mt-10">
                {posts.map((post) => (
                  <BlogCard key={post._id || post.slug} post={post} />
                ))}
              </div>
            )}

            <div className="mt-14">
              <NewsletterWidget source="blog-category" category={category} />
            </div>
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
}
