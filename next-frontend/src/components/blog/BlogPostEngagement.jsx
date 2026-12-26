'use client';

import { useRouter } from 'next/navigation';
import AuthorBioCard, { isKnownBlogAuthor } from '@/components/blog/AuthorBioCard';
import CommentSection from '@/components/blog/CommentSection';
import LikeFavorite from '@/components/blog/LikeFavorite';
import NewsletterWidget from '@/components/blog/NewsletterWidget';

/**
 * Post footer: tags, like, save, comments and the author line up with the text;
 * the newsletter closes the page in a full-width panel.
 */
export default function BlogPostEngagement({ post, onPostUpdate }) {
  const router = useRouter();
  const showAuthor = isKnownBlogAuthor(post.author);
  const tags = post.tags?.length ? post.tags : [];

  return (
    <footer>
      <div className="tv-duo">
        <div className="article-main">
          <section aria-label="Engage with this post">
            {tags.length > 0 && (
              <div className="article-tags">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => router.push(`/blog?tag=${encodeURIComponent(tag)}`)}
                    className="hover:text-[var(--text-primary)]"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}

            <LikeFavorite post={post} onUpdate={onPostUpdate} />

            <div className="article-divider">
              <CommentSection postId={post._id} />
            </div>
          </section>

          {showAuthor ? (
            <section className="article-divider" aria-label="About the author">
              <AuthorBioCard author={post.author} />
            </section>
          ) : null}
        </div>
      </div>

      <section className="mt-14 lg:mt-18" aria-label="Where Next? newsletter signup">
        <NewsletterWidget source="blog-footer" sourceDetail={post.category} category={post.category} embedded />
      </section>
    </footer>
  );
}
