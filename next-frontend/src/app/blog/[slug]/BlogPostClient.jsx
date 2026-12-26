'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/common/Header';
import Footer from '@/components/common/Footer';
import Headline from '@/components/common/Headline';
import OptimizedImage from '@/components/common/OptimizedImage';
import ContentsBar from '@/components/common/ContentsBar';
import BlogPostEngagement from '@/components/blog/BlogPostEngagement';
import ShareButtons from '@/components/common/ShareButtons';
import RelatedPosts from '@/components/blog/RelatedPosts';
import blogService from '@/services/blogService';
import BlogViewCount from '@/components/blog/BlogViewCount';
import { logBlogLinkClick, logBlogRead, logBlogView } from '@/utils/analytics';
import { articleReadProgress, BLOG_READ_THRESHOLD, classifyBlogLink } from '@/lib/blogTelemetry';
import { blogCategoryLabel } from '@/lib/blogCategories';
import { injectHeadingIdsIntoHtml, parseBlogHeadingsFromHtml } from '@/utils/blogHeadings';
import { blogContents, presentBlogHtml } from '@/utils/blogPresentation';
import { enhanceBlogTablesInHtml } from '@/utils/blogTables';
import { linkifyParkNamesHtml, linkifyUrlsHtml } from '@/utils/parkLinkifier';
import { insertIntroLink } from '@/lib/blogIntroLink';
import { ArrowLeft, BookOpen, Calendar, Clock } from '@components/icons';
import { useChecklistTicks } from '@/hooks/useChecklistTicks';
import '@/styles/blog-prose.css';

const blogViewSessionKey = (slug) => `tv-blog-view:${slug}`;

const BackToBlog = () => (
  <Link href="/blog" className="article-back">
    <ArrowLeft className="h-4 w-4" />
    Back to Blog
  </Link>
);

const BlogPostSkeleton = () => (
  <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
    <Header />
    <div className="public-shell animate-pulse py-10" aria-hidden="true">
      <div className="tv-read">
        <div className="article-bone h-14" />
        <div className="article-bone mt-4 h-14 max-w-md" />
      </div>
      <div className="tv-pic article-cover tv-read tv-read--wide mt-10" />
      <div className="tv-read space-y-4">
        {Array.from({ length: 7 }).map((_, index) => (
          <div key={index} className="article-bone h-6" />
        ))}
      </div>
    </div>
  </div>
);

const BlogPostNotFound = () => (
  <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
    <Header />
    <div className="public-shell">
      <div className="tv-section tv-read">
      <BookOpen className="mb-4 h-7 w-7" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
      <h1 className="tv-h1 tv-h1--text">
        This story isn&apos;t available
      </h1>
      <p className="tv-lead mt-5 mb-7">
        The post may have moved, been unpublished, or the link is incomplete.
      </p>
      <Link href="/blog" className="tv-btn">
        <ArrowLeft className="h-4 w-4" />
        Back to Blog
      </Link>
      </div>
    </div>
  </div>
);

const BlogPostClient = ({ slug, initialPost = null, trailieAsk = null }) => {
  const articleRef = useRef(null);
  const viewTrackedRef = useRef(false);
  const [post, setPost] = useState(initialPost);
  const [loading, setLoading] = useState(!initialPost);
  const [readingProgress, setReadingProgress] = useState(0);

  // Always refetch fresh post data — ISR snapshot may lack featuredImage if hero was added after publish.
  useEffect(() => {
    if (!slug) return;

    let cancelled = false;
    blogService.clearBlogCache();

    blogService
      .getPostBySlug(slug)
      .then((data) => {
        if (cancelled || !data) return;
        setPost(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!post?.slug || viewTrackedRef.current) {
      return;
    }

    const sessionKey = blogViewSessionKey(post.slug);
    try {
      if (sessionStorage.getItem(sessionKey)) {
        return;
      }
    } catch {
      // sessionStorage unavailable (private mode, blocked)
    }

    viewTrackedRef.current = true;

    logBlogView(post.title, post._id, post.category || 'general');

    blogService
      .trackView(post.slug)
      .then((views) => {
        try {
          sessionStorage.setItem(sessionKey, '1');
        } catch {
          // ignore
        }
        setPost((prev) => {
          if (!prev) return prev;
          const nextViews =
            typeof views === 'number' ? views : (prev.views || 0) + 1;
          return { ...prev, views: nextViews };
        });
      })
      .catch(() => {});
  }, [post?.slug, post?._id, post?.title, post?.category]);

  const headings = useMemo(() => parseBlogHeadingsFromHtml(post?.content || ''), [post?.content]);
  const contents = useMemo(() => blogContents(headings), [headings]);
  // Same string on server and client, so tables and timed stops never shift after load.
  const contentHtml = useMemo(() => {
    const withIds = injectHeadingIdsIntoHtml(post?.content || '', headings);
    const presented = enhanceBlogTablesInHtml(presentBlogHtml(withIds));
    return insertIntroLink(linkifyParkNamesHtml(linkifyUrlsHtml(presented), slug), trailieAsk);
  }, [headings, post?.content, slug, trailieAsk]);
  useChecklistTicks(articleRef, loading ? null : post?.slug, contentHtml);

  useEffect(() => {
    const handleScroll = () => {
      if (!articleRef.current) {
        return;
      }

      const rect = articleRef.current.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const consumed = Math.min(Math.max(-rect.top, 0), Math.max(total, 0));
      const nextProgress = total > 0 ? (consumed / total) * 100 : 0;
      setReadingProgress(nextProgress);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [post]);

  // Analytics only: blog_viewed once the reader is halfway through this post,
  // and blog_park_clicked / blog_cta_clicked for TrailVerse links inside it.
  const readTrackedSlugRef = useRef(null);
  useEffect(() => {
    const postSlug = post?.slug;
    const article = articleRef.current;
    if (!postSlug || !article) return undefined;

    const handleReadScroll = () => {
      if (readTrackedSlugRef.current === postSlug || !articleRef.current) return;
      const progress = articleReadProgress(articleRef.current.getBoundingClientRect(), window.innerHeight);
      if (progress < BLOG_READ_THRESHOLD) return;
      readTrackedSlugRef.current = postSlug;
      logBlogRead({ slug: postSlug, category: post?.category || null });
    };

    const handleLinkClick = (event) => {
      const link = event.target?.closest?.('a[href]');
      if (!link || !article.contains(link)) return;
      const classified = classifyBlogLink(link.getAttribute('href'), window.location.origin);
      if (!classified) return;
      logBlogLinkClick({ slug: postSlug, ...classified, placement: link.dataset.placement });
    };

    window.addEventListener('scroll', handleReadScroll, { passive: true });
    article.addEventListener('click', handleLinkClick);
    handleReadScroll();
    return () => {
      window.removeEventListener('scroll', handleReadScroll);
      article.removeEventListener('click', handleLinkClick);
    };
  }, [post?.slug, post?.category, loading]);

  const formatDate = (date) => {
    const parsed = new Date(date);
    if (!date || Number.isNaN(parsed.getTime())) {
      return null;
    }
    return parsed.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const displayDate = formatDate(post?.publishedAt || post?.createdAt || post?.updatedAt);

  if (loading) {
    return <BlogPostSkeleton />;
  }

  if (!post) {
    return <BlogPostNotFound />;
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <Header />

      <div
        aria-hidden="true"
        className="fixed top-0 left-0 z-50 h-0.5"
        style={{ width: `${readingProgress}%`, backgroundColor: 'var(--link)' }}
      />

      <article ref={articleRef} className="public-shell">
        <header className="article-top tv-read">
          <BackToBlog />

          <h1 className="tv-h1 tv-h1--text">
            <Headline text={post.title} />
          </h1>

            {post.excerpt && <p className="article-deck">{post.excerpt}</p>}

            <div className="article-by">
              <ul>
                <li className="font-medium" style={{ color: 'var(--text-primary)' }}>By {(post.author && post.author !== 'Admin') ? post.author : 'Krishna'}</li>
                <li>{blogCategoryLabel(post.category)}</li>
                {displayDate ? (
                  <li className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" style={{ color: 'var(--icon-event)' }} aria-hidden="true" />
                    {displayDate}
                  </li>
                ) : null}
                <li className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
                  {post.readTime} min read
                </li>
                <li className="empty:hidden"><BlogViewCount views={post.views} /></li>
              </ul>
              <div className="shrink-0">
                <ShareButtons
                  url={`https://www.nationalparksexplorerusa.com/blog/${post.slug}`}
                  title={post.title}
                  description={post.excerpt}
                  image={post.featuredImage}
                  type="article"
                  blogPost={{
                    slug: post.slug,
                    title: post.title,
                    excerpt: post.excerpt,
                    author: post.author,
                    category: post.category,
                    publishedAt: post.publishedAt,
                    readTime: post.readTime,
                    featuredImage: post.featuredImage,
                    content: post.content,
                  }}
                />
              </div>
            </div>
        </header>

        {post.featuredImage && (
          <div className="tv-pic article-cover tv-read tv-read--wide">
            <OptimizedImage src={post.featuredImage} alt={post.title} />
          </div>
        )}

        <div className="tv-read">
          {contents.length > 0 && <ContentsBar label="In this guide" items={contents} />}
          <div className="blog-prose" dangerouslySetInnerHTML={{ __html: contentHtml }} />
        </div>

        <BlogPostEngagement post={post} onPostUpdate={setPost} />

        <RelatedPosts currentPostId={post._id} category={post.category} tags={post.tags || []} />
      </article>

      <Footer />
    </div>
  );
};

export default BlogPostClient;
