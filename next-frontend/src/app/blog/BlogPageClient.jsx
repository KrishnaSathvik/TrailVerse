'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, BookOpen, ChevronLeft, ChevronRight } from '@components/icons';
import BlogCard from '@/components/blog/BlogCard';
import Button from '@/components/common/Button';
import PageTop from '@/components/common/PageTop';
import blogService from '@/services/blogService';
import NewsletterWidget from '@/components/blog/NewsletterWidget';
import BlogCategoryNav from '@/components/blog/BlogCategoryNav';
import { mapBlogNavCategories } from '@/lib/blogCategories';
import { reportHref } from '@/lib/reportLinks';

const ARCHIVE_PAGE_SIZE = 9;

const CardsSkeleton = ({ count, className }) => (
  <div className={`tv-grid ${className} animate-pulse pb-14`} aria-hidden="true">
    {Array.from({ length: count }).map((_, index) => (
      <div key={index}>
        <div className="tv-pic mb-4" style={{ aspectRatio: '16 / 9' }} />
        <div className="article-bone h-6 w-3/4" />
      </div>
    ))}
  </div>
);

/** A TrailVerse report, as one full-width row. */
const ReportRow = ({ href, label, title, text, action }) => (
  <a href={href} className="article-row group">
    <div className="min-w-0">
      <p className="text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>{label}</p>
      <h3 className="tv-h3 mt-1">{title}</h3>
      <p className="mt-1.5" style={{ color: 'var(--text-secondary)' }}>{text}</p>
    </div>
    <span className="tv-more shrink-0 group-hover:underline">
      {action} <ArrowRight className="h-4 w-4" />
    </span>
  </a>
);

const BLOG_PATH = '/blog';

// Keep query reading in a small client boundary so the public hub can be ISR.
function BlogQueryState({ onTagChange }) {
  const searchParams = useSearchParams();
  const tag = (searchParams.get('tag') || '').trim();
  useEffect(() => { onTagChange(tag); }, [tag, onTagChange]);
  return null;
}

const BlogContent = ({ initialData }) => {
  const router = useRouter();
  const [selectedTag, setSelectedTag] = useState(initialData?.initialTag || '');
  const [currentPage, setCurrentPage] = useState(1);
  const [posts, setPosts] = useState(initialData?.posts || []);
  const [featuredPosts, setFeaturedPosts] = useState(initialData?.featuredPosts || []);
  const [popularPosts, setPopularPosts] = useState(initialData?.popularPosts || []);
  const [categories, setCategories] = useState(initialData?.categories || []);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);
  const [totalPages, setTotalPages] = useState(initialData?.totalPages || 1);
  const resultsAnchorRef = useRef(null);
  const shouldScrollToResultsRef = useRef(false);
  const hasSkippedInitialFetch = useRef(Boolean(initialData));

  const showArchive = Boolean(selectedTag);
  const heroFeaturedPosts = featuredPosts.slice(0, 2);

  const onTagChange = useCallback(tag => {
    setSelectedTag(tag);
    setCurrentPage(1);
  }, []);

  useEffect(() => {
    if (hasSkippedInitialFetch.current) {
      hasSkippedInitialFetch.current = false;
      return;
    }

    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        // SSR already supplied the shared hub data; tag/page changes only need posts.
        if (!initialData) {
          const [categoriesData, featuredData, popularData] = await Promise.all([
            blogService.getBlogCategories(), blogService.getFeaturedPosts(2), blogService.getPopularPosts(2),
          ]);
          if (cancelled) return;
          setCategories(mapBlogNavCategories(categoriesData?.data));
          setFeaturedPosts(featuredData.data || []);
          setPopularPosts((popularData.data || []).slice(0, 2));
        }

        if (!selectedTag) {
          setPosts([]);
          setTotalPages(1);
          return;
        }

        const params = {
          page: currentPage,
          limit: ARCHIVE_PAGE_SIZE,
          tag: selectedTag,
        };

        const data = await blogService.getAllPosts(params);
        if (cancelled) return;
        setPosts(data.data || []);
        setTotalPages(Math.max(1, Math.ceil((data.total || 0) / ARCHIVE_PAGE_SIZE)));
      } catch {
        if (!cancelled) setError('Failed to load blog posts. Please try again later.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [currentPage, selectedTag, initialData]);

  useEffect(() => {
    if (!shouldScrollToResultsRef.current || loading) {
      return;
    }

    shouldScrollToResultsRef.current = false;
    resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, selectedTag, currentPage]);

  const clearTagFilter = () => {
    setSelectedTag('');
    setCurrentPage(1);
    router.replace(BLOG_PATH, { scroll: false });
  };

  return (
    <>
      <Suspense fallback={null}><BlogQueryState onTagChange={onTagChange} /></Suspense>
      <PageTop
        eyebrow="Stories & Guides"
        icon="BookOpen"
        iconColor="var(--icon-travel)"
        title="Travel Journal"
        description={<>Expert guides, travel tips, and inspiring stories from America&apos;s national parks.</>}
      />

      <div className="public-shell pb-16">
        {categories.length > 0 && (
          <div className="mb-10 lg:mb-14">
            <BlogCategoryNav categories={categories} activeId={null} />
          </div>
        )}

        {loading ? (
          <CardsSkeleton count={showArchive ? 6 : 4} className={showArchive ? 'tv-grid--3' : ''} />
        ) : (
          <>
            {!showArchive && heroFeaturedPosts.length > 0 && (
              <section className="mb-14 lg:mb-20">
                <div className="tv-head">
                  <h2 className="tv-h2">Featured <span className="tv-soft">Stories</span></h2>
                </div>
                <div className="tv-grid">
                  {heroFeaturedPosts.map((post) => (
                    <BlogCard key={post._id} post={post} />
                  ))}
                </div>
              </section>
            )}

            {!showArchive && popularPosts.length > 0 && (
              <section className="mb-14 lg:mb-20">
                <div className="tv-head">
                  <h2 className="tv-h2">Popular <span className="tv-soft">Posts</span></h2>
                  <p style={{ color: 'var(--text-tertiary)' }}>Most-read stories right now.</p>
                </div>
                <div className="tv-grid">
                  {popularPosts.map((post) => (
                    <BlogCard key={post._id} post={post} />
                  ))}
                </div>
              </section>
            )}

            <div ref={resultsAnchorRef} className="scroll-mt-24" />

            {showArchive && selectedTag && (
              <div className="mb-8 flex flex-wrap items-center gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>Filtered by tag:</span>
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>#{selectedTag}</span>
                <Button
                  onClick={() => {
                    shouldScrollToResultsRef.current = true;
                    clearTagFilter();
                  }}
                  size="sm"
                  className="ml-2"
                >
                  Clear filter
                </Button>
              </div>
            )}

            {showArchive && (
              error ? (
                <div className="py-12">
                  <AlertCircle className="mb-3 h-7 w-7" style={{ color: 'var(--error)' }} aria-hidden="true" />
                  <h3 className="tv-h3">Something went wrong</h3>
                  <p className="mt-2 mb-6" style={{ color: 'var(--text-secondary)' }}>{error}</p>
                  <Button onClick={() => window.location.reload()} variant="secondary" size="md">Try Again</Button>
                </div>
              ) : posts.length > 0 ? (
                <>
                  <div className="tv-grid tv-grid--3 mb-12">
                    {posts.map((post) => (
                      <BlogCard key={post._id} post={post} />
                    ))}
                  </div>

                  {totalPages > 1 && (
                    <div className="mb-14 flex flex-wrap items-center gap-2">
                      <Button
                        onClick={() => setCurrentPage((previous) => previous - 1)}
                        disabled={currentPage === 1}
                        variant="secondary"
                        size="sm"
                        aria-label="Previous page"
                        icon={ChevronLeft}
                      />

                      {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                        <button
                          key={page}
                          type="button"
                          onClick={() => {
                            setCurrentPage(page);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          aria-current={currentPage === page ? 'page' : undefined}
                          className="tv-chip"
                        >
                          {page}
                        </button>
                      ))}

                      <Button
                        onClick={() => setCurrentPage((previous) => previous + 1)}
                        disabled={currentPage === totalPages}
                        variant="secondary"
                        size="sm"
                        aria-label="Next page"
                        icon={ChevronRight}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="py-12">
                  <BookOpen className="mb-3 h-7 w-7" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
                  <p className="tv-h3">No articles found</p>
                  <p className="mt-2" style={{ color: 'var(--text-secondary)' }}>Browse by category above or clear the tag filter.</p>
                </div>
              )
            )}
          </>
        )}

        <div className="border-b border-[var(--border)]">
          <ReportRow
            href={reportHref('/reports/national-parks-2025.html')}
            label="Data Investigation"
            title={<>America&apos;s Parks Are Being Loved to Death</>}
            text="323 million visits. A $23B repair bill. 10 parks absorb half the crowd. Explore the data."
            action="Read Report"
          />
          <ReportRow
            href={reportHref('/reports/when-to-go.html')}
            label="Interactive Tool"
            title="When to Go. Without the Crowd."
            text="Month-by-month crowd levels, shoulder season windows, and permit info for all 64 national parks."
            action="View Calendar"
          />
        </div>

        <div className="mt-12">
          <NewsletterWidget source="blog-listing" />
        </div>
      </div>
    </>
  );
};

export default function BlogPage({ initialData }) {
  return <BlogContent initialData={initialData} />;
}
