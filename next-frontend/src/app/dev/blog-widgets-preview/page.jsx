import { notFound } from 'next/navigation';
import BlogPostClient from '@/app/blog/[slug]/BlogPostClient';
import previewPost from './joshuaTreePreviewPost.json';

/**
 * Preview-only copy of the unpublished Joshua Tree post with its widget
 * markers in place, so the widgets can be checked on a Vercel preview before
 * merge. It reads no post from the database and writes nothing: the post
 * comes from the JSON file beside this page (made with the admin markdown
 * importer), and BlogPostClient's previewMode turns off view counts,
 * analytics, likes and comments. The widgets read live park data as they
 * would on the real post.
 *
 * Shown on Vercel preview deployments and in local development only;
 * production returns 404.
 */
export const metadata = {
  title: 'Blog widget preview | TrailVerse',
  robots: { index: false, follow: false },
};

export default function BlogWidgetsPreviewPage() {
  const allowed = process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development';
  if (!allowed) notFound();

  const post = {
    ...previewPost,
    _id: 'preview-joshua-tree',
    publishedAt: null,
    views: 0,
    readTime: Math.max(1, Math.ceil(previewPost.content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length / 200)),
  };

  return (
    <>
      <div
        role="note"
        className="px-4 py-2 text-center text-sm font-semibold"
        style={{ backgroundColor: '#f59e0b', color: '#111827' }}
      >
        Preview copy of an unpublished post. Not on the live site; the widgets show live park data.
      </div>
      <BlogPostClient slug={post.slug} initialPost={post} previewMode />
    </>
  );
}
