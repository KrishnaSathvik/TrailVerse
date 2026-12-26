'use client';

import React, { memo } from 'react';
import Link from 'next/link';
import { Clock, Tag } from '@components/icons';
import Headline from '../common/Headline';
import OptimizedImage from '../common/OptimizedImage';
import PhotoCard from '../common/PhotoCard';
import BlogViewCount from './BlogViewCount';
import { blogCategoryLabel } from '@/lib/blogCategories';

/** One post: photo, title under it, then the excerpt and facts. */
const BlogCard = memo(({ post }) => (
  <Link href={`/blog/${post.slug}`} className="article-card">
    <PhotoCard
      media={<OptimizedImage src={post.imageUrl || post.featuredImage} alt={post.title} />}
      title={<Headline text={post.title} />}
      text={post.excerpt}
      ratio="16 / 9"
      meta={(
        <>
          <span className="inline-flex items-center gap-1.5">
            <Tag className="h-4 w-4" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
            {blogCategoryLabel(post.category)}
          </span>
          {post.readTime ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" style={{ color: 'var(--icon-travel)' }} aria-hidden="true" />
              {post.readTime} min read
            </span>
          ) : null}
          <BlogViewCount views={post.views} />
        </>
      )}
    />
  </Link>
));

BlogCard.displayName = 'BlogCard';

export default BlogCard;
