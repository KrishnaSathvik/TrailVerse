'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from '@components/icons';
import BlogCard from '@/components/blog/BlogCard';
import blogService from '@/services/blogService';

function RelatedPostsSkeleton() {
  return Array.from({ length: 3 }).map((_, index) => (
    <div key={index} className="animate-pulse" aria-hidden="true">
      <div className="tv-pic mb-4" style={{ aspectRatio: '16 / 9' }} />
      <div className="h-6 w-3/4 rounded-full" style={{ backgroundColor: 'var(--skeleton)' }} />
    </div>
  ));
}

export default function RelatedPosts({
  currentPostId,
  category,
  tags = [],
  isPublic = false,
}) {
  const [relatedPosts, setRelatedPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentPostId) return;

    let cancelled = false;

    const fetchRelatedPosts = async () => {
      try {
        setLoading(true);
        const posts = await blogService.getRelatedPosts(currentPostId, category, tags);
        if (!cancelled) setRelatedPosts(posts);
      } catch (error) {
        console.error('Error fetching related posts:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchRelatedPosts();

    return () => {
      cancelled = true;
    };
  }, [currentPostId, category, tags]);

  if (!loading && relatedPosts.length === 0) {
    return null;
  }

  return (
    <section className="tv-section" aria-labelledby="related-posts-heading">
      <div className="tv-head">
        <div>
          <h2 id="related-posts-heading" className="tv-h2">
            Keep reading
          </h2>
          <p className="tv-lead mt-3">More on this topic from TrailVerse</p>
        </div>
        {!isPublic && !loading && (
          <Link href="/blog" className="tv-more">
            All articles
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      <div className="tv-grid tv-grid--3">
        {loading ? <RelatedPostsSkeleton /> : relatedPosts.map((post) => <BlogCard key={post._id} post={post} />)}
      </div>
    </section>
  );
}
