'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import blogService from '@/services/blogService';
import imageUploadService from '@/services/imageUploadService';
import ModernRichTextEditor from '@components/ModernRichTextEditor';
import AdminShell from '@components/admin/AdminShell';
import { AdminLoading, AdminSection, AdminBadge, AdminFieldError, AdminIconButton } from '@components/admin/AdminUI';
import { BLOG_CATEGORIES, normalizeBlogCategory } from '@/lib/blogCategories';
import { AUTOSAVE_TARGET, resolveAutosaveTarget, toAutosavePayload } from '@/lib/blogAutosave';
import OptimizedImage from '@components/common/OptimizedImage';
import LoadingSpinner from '@components/common/LoadingSpinner';
import { Upload, X } from '@components/icons';
import Link from 'next/link';
import '@/app/admin/blog/ModernBlogEditor.css';

const EMPTY_FORM = {
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  category: '',
  tags: [],
  featuredImage: '',
  featured: false,
  status: 'draft',
  scheduledAt: '',
  isScheduled: false,
  seoSchema: '',
  metaDescription: '',
  seoNoindex: false
};

const createSlug = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Parse a .md file string into BlogPost form fields.
 * Strips YAML frontmatter, converts Markdown body to HTML,
 * injects JSON-LD schema if present in frontmatter.
 */
function parseMarkdownArticle(mdContent) {
  // --- Strip and parse YAML frontmatter ---
  const frontmatter = {};
  let body = mdContent;

  const fmMatch = mdContent.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fmMatch) {
    const fmRaw = fmMatch[1];
    body = fmMatch[2];

    fmRaw.split('\n').forEach(line => {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) return;
      const key = line.slice(0, colonIdx).trim();
      let val = line.slice(colonIdx + 1).trim();

      // Handle array values like: tags: [a, b, c] or tags: ["a","b"]
      if (val.startsWith('[') && val.endsWith(']')) {
        val = val.slice(1, -1).split(',').map(v => v.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      }
      // Handle multi-line arrays (- item format) — collect next lines starting with '-'
      frontmatter[key] = val;
    });

    // Handle block array style (- item on separate lines)
    const blockArrayRegex = /^(\w+):\s*\n((?:[ \t]+-[^\n]+\n?)+)/gm;
    let blockMatch;
    while ((blockMatch = blockArrayRegex.exec(fmRaw)) !== null) {
      const key = blockMatch[1];
      const items = blockMatch[2].match(/- ([^\n]+)/g)?.map(m => m.replace('- ', '').trim()) || [];
      frontmatter[key] = items;
    }
  }

  // --- Convert Markdown to HTML ---
  // Use a simple but reliable inline converter (no external deps needed)
  let html = body
    // Headings
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Bold + italic
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/_(.+?)_/g, '<em>$1</em>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    // Images
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />')
    // Blockquotes
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    // Horizontal rules
    .replace(/^[-*_]{3,}$/gm, '<hr />')
    // Unordered lists — group consecutive li items
    .replace(/^[-*+] (.+)$/gm, '<li>$1</li>')
    // Ordered lists
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

  // Wrap consecutive <li> items in <ul> or <ol>
  html = html.replace(/(<li>.*<\/li>\n?)+/g, match => `<ul>${match}</ul>`);

  // Tables — convert markdown table blocks to HTML
  html = html.replace(
    /^(\|.+\|[ \t]*\n)(\|[ \t]*[-:]+[-| :\t]*\n)((\|.+\|[ \t]*\n?)*)/gm,
    (match, headerLine, separatorLine, bodyBlock) => {
      const parseRow = (row, tag) =>
        '<tr>' + row.replace(/^\||\|$/g, '').split('|')
          .map(cell => `<${tag}>${cell.trim()}</${tag}>`).join('') + '</tr>';
      const thead = '<thead>' + parseRow(headerLine.trim(), 'th') + '</thead>';
      const bodyRows = bodyBlock.trim().split('\n')
        .filter(r => r.trim())
        .map(r => parseRow(r.trim(), 'td')).join('');
      const tbody = bodyRows ? '<tbody>' + bodyRows + '</tbody>' : '';
      return '<table>' + thead + tbody + '</table>\n';
    }
  );

  // Paragraphs — wrap non-HTML lines
  const lines = html.split('\n');
  const result = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    if (/^<(h[1-6]|ul|ol|li|blockquote|hr|pre|div|script|table)/.test(line)) {
      result.push(line);
    } else if (line) {
      result.push(`<p>${line}</p>`);
    }
    i++;
  }
  html = result.join('\n');

  // --- Extract title from H1 if not in frontmatter ---
  let title = frontmatter.title || '';
  if (!title) {
    const h1Match = body.match(/^# (.+)$/m);
    if (h1Match) title = h1Match[1];
  }
  // Remove H1 from HTML if it duplicates the title field
  if (title) {
    html = html.replace(`<h1>${title}</h1>`, '').trim();
  }

  // --- Build slug ---
  const slug = frontmatter.slug || createSlug(title);

  // --- Excerpt ---
  const excerpt = (frontmatter.description || frontmatter.excerpt || '')
    .toString().slice(0, 295);

  // --- Tags ---
  let tags = frontmatter.tags || [];
  if (typeof tags === 'string') {
    tags = tags.split(',').map(t => t.trim()).filter(Boolean);
  }

  // --- Category ---
  const category = frontmatter.category || 'Park Guides';

  // --- Featured image ---
  const featuredImage = frontmatter.image || frontmatter.featuredImage || '';

  // --- Author ---
  const author = frontmatter.author || 'Krishna';

  // --- SEO schema (JSON-LD) — store separately, not in HTML content ---
  const seoSchema = frontmatter.faqSchema || frontmatter.seo_schema || frontmatter.schema || frontmatter.jsonld || '';

  return { title, slug, excerpt, content: html, tags, category, featuredImage, author, seoSchema };
}

const BlogPostForm = ({ mode, postId }) => {
  const isEditMode = mode === 'edit';
  const draftStorageKey = isEditMode ? `blog_draft_edit_${postId}` : 'blog_draft_new';
  const { showToast } = useToast();
  const router = useRouter();

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [newTag, setNewTag] = useState('');
  const [imagePreview, setImagePreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [lastSavedTarget, setLastSavedTarget] = useState(null);
  const [validationErrors, setValidationErrors] = useState({});
  const [initialLoading, setInitialLoading] = useState(isEditMode);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const mdFileInputRef = useRef(null);

  useEffect(() => {
    if (!isEditMode || !postId) {
      return;
    }

    let cancelled = false;

    const loadPost = async () => {
      try {
        setInitialLoading(true);
        const post = await blogService.getPostById(postId);
        if (cancelled) {
          return;
        }

        const nextValue = {
          title: post.title || '',
          slug: post.slug || '',
          excerpt: post.excerpt || '',
          content: post.content || '',
          category: normalizeBlogCategory(post.category || 'park-guides'),
          tags: post.tags || [],
          featuredImage: post.featuredImage || '',
          featured: post.featured || false,
          status: post.status || 'draft',
          scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString().slice(0, 16) : '',
          isScheduled: Boolean(post.scheduledAt),
          seoSchema: post.seoSchema || '',
          metaDescription: post.metaDescription || '',
          seoNoindex: Boolean(post.seoNoindex)
        };

        // Published posts autosave to a browser slot (never to the live article);
        // offer to restore unsaved edits from a previous session.
        let restored = null;
        if (nextValue.status === 'published' && typeof window !== 'undefined') {
          const saved = window.localStorage.getItem(draftStorageKey);
          if (saved) {
            try {
              const draft = JSON.parse(saved);
              if (window.confirm('Found unsaved edits for this published post. Restore them?')) {
                restored = { ...nextValue, ...draft, status: nextValue.status };
              } else {
                window.localStorage.removeItem(draftStorageKey);
              }
            } catch {
              window.localStorage.removeItem(draftStorageKey);
            }
          }
        }

        setFormData(restored || nextValue);
        setImagePreview((restored || nextValue).featuredImage || null);
      } catch (error) {
        showToast('Failed to load post', 'error');
        router.push('/admin/content');
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    };

    loadPost();

    return () => {
      cancelled = true;
    };
  }, [draftStorageKey, isEditMode, postId, router, showToast]);

  useEffect(() => {
    if (isEditMode || typeof window === 'undefined') {
      return;
    }

    const savedDraft = window.localStorage.getItem(draftStorageKey);
    if (!savedDraft) {
      return;
    }

    try {
      const draft = JSON.parse(savedDraft);
      if (window.confirm('Found a saved draft. Restore it?')) {
        setFormData(draft);
        setImagePreview(draft.featuredImage || null);
      }
    } catch {
      window.localStorage.removeItem(draftStorageKey);
    }
  }, [draftStorageKey, isEditMode]);

  const wordCount = formData.content
    ? formData.content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length
    : 0;

  const updateFormField = (name, nextValue) => {
    setFormData((previous) => {
      const updated = {
        ...previous,
        [name]: nextValue
      };

      if (name === 'title' && !isEditMode) {
        updated.slug = createSlug(nextValue);
      }

      return updated;
    });

    if (validationErrors[name]) {
      setValidationErrors((previous) => {
        const nextErrors = { ...previous };
        delete nextErrors[name];
        return nextErrors;
      });
    }
  };

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    updateFormField(name, type === 'checkbox' ? checked : value);
  };

  const buildPayload = useCallback((requestedStatus) => {
    let finalStatus = requestedStatus;
    let scheduledAt = null;

    if (formData.isScheduled && formData.scheduledAt) {
      const scheduledDate = new Date(formData.scheduledAt);
      if (scheduledDate > new Date()) {
        finalStatus = 'scheduled';
        // Convert local datetime to UTC ISO string so the server stores the correct time
        scheduledAt = scheduledDate.toISOString();
      }
    }

    return {
      title: formData.title.trim(),
      slug: (formData.slug || createSlug(formData.title)).trim(),
      excerpt: formData.excerpt.trim(),
      metaDescription: formData.metaDescription.trim() || null,
      seoNoindex: Boolean(formData.seoNoindex),
      content: formData.content.trim(),
      category: normalizeBlogCategory(formData.category),
      tags: formData.tags,
      featuredImage: formData.featuredImage || null,
      featured: formData.featured,
      author: 'Admin',
      status: finalStatus,
      scheduledAt,
      readTime: Math.max(1, Math.ceil(wordCount / 200)),
      seoSchema: formData.seoSchema || null
    };
  }, [formData]);

  const handleAutoSave = useCallback(async () => {
    setAutoSaving(true);
    try {
      // Autosave never changes status/schedule/publish date (see lib/blogAutosave).
      const target = resolveAutosaveTarget({ isEditMode, postId, serverStatus: formData.status });
      if (target === AUTOSAVE_TARGET.SERVER) {
        await blogService.updatePost(postId, toAutosavePayload(buildPayload(formData.status)));
      } else if (typeof window !== 'undefined') {
        window.localStorage.setItem(draftStorageKey, JSON.stringify(formData));
      }
      setLastSavedTarget(target);
      setLastSaved(new Date());
    } catch (error) {
      console.error('Auto-save failed:', error);
    } finally {
      window.setTimeout(() => setAutoSaving(false), 400);
    }
  }, [buildPayload, draftStorageKey, formData, isEditMode, postId]);

  useEffect(() => {
    if (initialLoading || !formData.title.trim() || !formData.content.trim()) {
      return;
    }

    const timer = window.setTimeout(() => {
      handleAutoSave();
    }, 30000);

    return () => window.clearTimeout(timer);
  }, [formData, handleAutoSave, initialLoading]);

  const handleAddTag = () => {
    const trimmed = newTag.trim();
    if (!trimmed || formData.tags.includes(trimmed)) {
      return;
    }

    setFormData((previous) => ({
      ...previous,
      tags: [...previous.tags, trimmed]
    }));
    setNewTag('');
  };

  const handleRemoveTag = (tagToRemove) => {
    setFormData((previous) => ({
      ...previous,
      tags: previous.tags.filter((tag) => tag !== tagToRemove)
    }));
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      imageUploadService.validateImageFile(file);
      setUploadingImage(true);

      const preview = await imageUploadService.createImagePreview(file);
      setImagePreview(preview);

      const uploadedImage = await imageUploadService.uploadSingleImage(file, {
        category: 'blog',
        isPublic: true
      });

      if (isEditMode && postId) {
        setSavingImage(true);
        await blogService.updatePost(postId, {
          featuredImage: uploadedImage.url
        });
        setLastSaved(new Date());
      }

      setFormData((previous) => ({
        ...previous,
        featuredImage: uploadedImage.url
      }));
      setImagePreview(uploadedImage.url);
      showToast('Featured image uploaded successfully', 'success');
    } catch (error) {
      setImagePreview(formData.featuredImage || null);
      showToast(error.message || 'Failed to upload image', 'error');
    } finally {
      setSavingImage(false);
      setUploadingImage(false);
      event.target.value = '';
    }
  };

  const handleMarkdownImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith('.md') && !file.name.endsWith('.markdown')) {
      showToast('Please select a Markdown (.md) file', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = parseMarkdownArticle(ev.target.result);

        // Only fill empty fields — don't overwrite existing content
        setFormData(prev => ({
          ...prev,
          title: prev.title || parsed.title,
          slug: prev.slug || parsed.slug,
          excerpt: prev.excerpt || parsed.excerpt,
          content: prev.content || parsed.content,
          tags: prev.tags?.length > 0 ? prev.tags : parsed.tags,
          category: prev.category || parsed.category,
          featuredImage: prev.featuredImage || parsed.featuredImage,
          author: prev.author || parsed.author,
          seoSchema: prev.seoSchema || parsed.seoSchema,
        }));

        // Set image preview if parsed a featured image
        if (!imagePreview && parsed.featuredImage) {
          setImagePreview(parsed.featuredImage);
        }

        showToast(`Imported "${parsed.title || file.name}" — review and publish!`, 'success');
      } catch (err) {
        console.error('Markdown import error:', err);
        showToast('Failed to parse Markdown file', 'error');
      }
    };
    reader.readAsText(file);

    // Reset input so same file can be re-imported
    e.target.value = '';
  };

  const validateForm = () => {
    const errors = {};

    if (!formData.title.trim()) {
      errors.title = 'Title is required';
    }

    if (!formData.excerpt.trim()) {
      errors.excerpt = 'Excerpt is required';
    } else if (formData.excerpt.length > 300) {
      errors.excerpt = 'Excerpt cannot exceed 300 characters';
    }

    if (!formData.content.trim() || formData.content === '<p></p>') {
      errors.content = 'Content is required';
    }

    if (!formData.category) {
      errors.category = 'Please select a category';
    }

    if (formData.isScheduled && !formData.scheduledAt) {
      errors.scheduledAt = 'Please select a scheduled date and time';
    }

    if (formData.isScheduled && formData.scheduledAt && new Date(formData.scheduledAt) <= new Date()) {
      errors.scheduledAt = 'Scheduled time must be in the future';
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const isLivePost = isEditMode && formData.status === 'published';

  const handleSubmit = async (requestedStatus) => {
    // On a live post the secondary action takes the article offline.
    if (isLivePost && requestedStatus === 'draft' && typeof window !== 'undefined'
      && !window.confirm('Unpublish this post? It will be removed from the site until you publish it again.')) {
      return;
    }

    // Check for unresolved affiliate placeholders before publishing
    if (requestedStatus === 'published') {
      const affiliatePlaceholders = [
        '{{AFFILIATE_LINK}}',
        '{{AFFILIATE_URL}}',
        '[AFFILIATE_LINK]',
        '[AFFILIATE_URL]',
        'YOUR_AFFILIATE_LINK',
        'INSERT_AFFILIATE',
        '{{REI_LINK}}',
        '{{BOOKING_LINK}}',
        '{{RECREATION_GOV_LINK}}'
      ];

      const contentToCheck = formData.content || '';
      const titleToCheck = formData.title || '';
      const foundPlaceholders = affiliatePlaceholders.filter(p =>
        contentToCheck.includes(p) || titleToCheck.includes(p)
      );

      if (foundPlaceholders.length > 0) {
        showToast(
          `Warning: ${foundPlaceholders.length} unresolved affiliate placeholder(s) found. Publishing anyway — replace these before going live.`,
          'warning'
        );
        await new Promise(resolve => setTimeout(resolve, 800));
      }
    }

    if (!validateForm()) {
      showToast('Please fix the errors before submitting', 'error');
      return;
    }

    setLoading(true);
    try {
      const payload = buildPayload(requestedStatus);

      if (isEditMode) {
        await blogService.updatePost(postId, payload);
      } else {
        await blogService.createPost(payload);
      }

      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(draftStorageKey);
      }

      const successMessage = payload.status === 'scheduled'
        ? `Post scheduled for ${new Date(payload.scheduledAt).toLocaleString()}`
        : payload.status === 'published'
        ? isLivePost ? 'Post updated' : isEditMode ? 'Post published' : 'Post published successfully'
        : isLivePost ? 'Post unpublished (saved as draft)' : isEditMode ? 'Draft updated' : 'Draft saved';

      showToast(successMessage, 'success');
      router.push('/admin/content');
    } catch (error) {
      showToast(error.message || 'Failed to save post', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditMode) {
      return;
    }

    if (!deleteConfirm) {
      setDeleteConfirm(true);
      window.setTimeout(() => setDeleteConfirm(false), 3000);
      return;
    }

    setLoading(true);
    try {
      await blogService.deletePost(postId);
      showToast('Post deleted successfully', 'success');
      router.push('/admin/content');
    } catch (error) {
      showToast(error.message || 'Failed to delete post', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) {
    return (
      <AdminShell title={isEditMode ? 'Edit post' : 'New post'} subtitle="Loading editor…">
        <AdminLoading label="Loading post…" />
      </AdminShell>
    );
  }

  const statusLabel = formData.status === 'published'
    ? 'Published'
    : formData.isScheduled && formData.scheduledAt
      ? 'Scheduled'
      : 'Draft';

  const statusTone = formData.status === 'published'
    ? 'success'
    : formData.isScheduled
      ? 'info'
      : 'warning';

  const affiliatePlaceholders = ['{{AFFILIATE_LINK}}', '{{AFFILIATE_URL}}', '[AFFILIATE_LINK]', 'YOUR_AFFILIATE_LINK', '{{REI_LINK}}', '{{BOOKING_LINK}}', '{{RECREATION_GOV_LINK}}'];
  const affiliateCount = affiliatePlaceholders.filter((p) => (formData.content || '').includes(p)).length;

  const headerActions = (
    <>
      <input
        ref={mdFileInputRef}
        type="file"
        accept=".md,.markdown"
        onChange={handleMarkdownImport}
        className="hidden"
        aria-hidden="true"
      />

      {(autoSaving || savingImage || lastSaved) && (
        <span className="admin-meta mr-1">
          {autoSaving || savingImage
            ? (savingImage ? 'Saving image…' : 'Saving…')
            : `${lastSavedTarget === AUTOSAVE_TARGET.LOCAL && isEditMode ? 'Saved locally' : 'Saved'} ${lastSaved.toLocaleTimeString()}`}
        </span>
      )}

      <Link href="/admin/content" className="tv-btn tv-btn--sm">Content</Link>

      <button
        type="button"
        onClick={() => mdFileInputRef.current?.click()}
        className="tv-btn tv-btn--sm"
        title="Import a .md article file"
      >
        Import .md
      </button>

      {isEditMode && formData.slug && (
        <Link
          href={`/blog/${formData.slug}`}
          target="_blank"
          className="tv-btn tv-btn--sm"
          title="Preview on site"
        >
          Preview
        </Link>
      )}

      {isEditMode && (
        <button type="button" onClick={handleDelete} className="tv-btn tv-btn--sm admin-danger" disabled={loading}>
          {deleteConfirm ? 'Confirm' : 'Delete'}
        </button>
      )}

      <button
        type="button"
        onClick={() => handleSubmit('draft')}
        className="tv-btn tv-btn--sm"
        disabled={loading || uploadingImage || savingImage}
      >
        {isLivePost ? 'Unpublish' : 'Draft'}
      </button>

      <button
        type="button"
        onClick={() => handleSubmit('published')}
        className="tv-btn tv-btn--sm tv-btn--go"
        disabled={loading || uploadingImage || savingImage}
      >
        {loading ? 'Saving…' : isLivePost ? 'Update' : 'Publish'}
      </button>
    </>
  );

  return (
    <AdminShell
      title={isEditMode ? 'Edit post' : 'New post'}
      subtitle={isEditMode ? 'Update content, SEO, and publishing settings.' : 'Draft and publish a blog article for TrailVerse.'}
      actions={headerActions}
    >
      <div className="mb-8 flex flex-wrap items-center gap-2">
        <AdminBadge tone={statusTone}>{statusLabel}</AdminBadge>
        <AdminBadge>{wordCount} words</AdminBadge>
        <AdminBadge>{Math.max(1, Math.ceil(wordCount / 200))} min read</AdminBadge>
        {affiliateCount > 0 && (
          <AdminBadge tone="warning">
            {affiliateCount} affiliate placeholder{affiliateCount > 1 ? 's' : ''}
          </AdminBadge>
        )}
      </div>

      <div className="blog-editor">
        <div className="blog-editor__stack">
          <AdminSection title="Title & URL" description="Headline and public slug">
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder="Post title"
              aria-label="Post title"
              aria-invalid={Boolean(validationErrors.title)}
              className="blog-title-input"
              autoFocus={!isEditMode}
            />
            <AdminFieldError>{validationErrors.title}</AdminFieldError>

            <div className="mt-5">
              <label className="admin-label" htmlFor="post-slug">
                <span>URL slug</span>
                {isEditMode && <span>Slug changes 301-redirect the old URL</span>}
              </label>
              <input
                id="post-slug"
                type="text"
                name="slug"
                value={formData.slug}
                onChange={handleChange}
                placeholder={formData.title ? createSlug(formData.title) : 'auto-from-title'}
                className="admin-field"
              />
              {formData.slug && <p className="admin-meta mt-2 break-all">/blog/{formData.slug}</p>}
            </div>
          </AdminSection>

          <AdminSection title="Summary" description="Card excerpt and search snippet">
            <label className="admin-label" htmlFor="post-excerpt">
              <span>Excerpt</span>
              <span>{formData.excerpt.length}/300</span>
            </label>
            <textarea
              id="post-excerpt"
              name="excerpt"
              value={formData.excerpt}
              onChange={handleChange}
              placeholder="Brief summary for blog cards and social previews"
              aria-invalid={Boolean(validationErrors.excerpt)}
              className="admin-field"
              maxLength={300}
              rows={3}
            />
            <AdminFieldError>{validationErrors.excerpt}</AdminFieldError>

            <div className="mt-5">
              <label className="admin-label" htmlFor="post-meta">
                <span>Meta description</span>
                <span>{formData.metaDescription.length}/160</span>
              </label>
              <textarea
                id="post-meta"
                name="metaDescription"
                value={formData.metaDescription}
                onChange={handleChange}
                placeholder="Optional — shown in Google results"
                className="admin-field"
                maxLength={160}
                rows={2}
              />
              <label className="blog-check">
                <input type="checkbox" name="seoNoindex" checked={formData.seoNoindex} onChange={handleChange} />
                Hide from search engines (noindex)
              </label>
            </div>
          </AdminSection>

          <AdminSection
            title="Body"
            description="Main article content"
            action={affiliateCount > 0 ? (
              <span className="admin-meta">Replace affiliate placeholders before publishing</span>
            ) : null}
          >
            <ModernRichTextEditor
              value={formData.content}
              onChange={(content) => updateFormField('content', content)}
              placeholder="Start writing…"
            />
            <AdminFieldError>{validationErrors.content}</AdminFieldError>
          </AdminSection>
        </div>

        <aside className="blog-editor__stack blog-editor__side">
          <AdminSection title="Featured image">
            {imagePreview ? (
              <>
                <div className="tv-pic aspect-[3/2]">
                  <OptimizedImage src={imagePreview} alt="Featured" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <label className="tv-btn tv-btn--sm cursor-pointer">
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                    Change image
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData((previous) => ({ ...previous, featuredImage: '' }));
                      setImagePreview(null);
                    }}
                    className="tv-btn tv-btn--sm admin-danger"
                  >
                    Remove image
                  </button>
                </div>
              </>
            ) : (
              <label className="blog-upload">
                <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                {uploadingImage ? (
                  <LoadingSpinner size="md" text="Uploading…" />
                ) : (
                  <>
                    <Upload size={24} style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
                    <span className="mt-2 font-medium">Upload image</span>
                    <span className="admin-meta">PNG, JPG, GIF · up to 10MB</span>
                  </>
                )}
              </label>
            )}
          </AdminSection>

          <AdminSection title="Category">
            <select
              name="category"
              value={formData.category}
              onChange={handleChange}
              aria-label="Category"
              aria-invalid={Boolean(validationErrors.category)}
              className="admin-field"
            >
              <option value="">Select category</option>
              {Object.entries(BLOG_CATEGORIES).map(([slug, meta]) => (
                <option key={slug} value={slug}>{meta.name}</option>
              ))}
            </select>
            <AdminFieldError>{validationErrors.category}</AdminFieldError>
          </AdminSection>

          <AdminSection title="Tags">
            <div className="mb-3 flex gap-2">
              <input
                type="text"
                value={newTag}
                onChange={(event) => setNewTag(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Add tag…"
                aria-label="Add tag"
                className="admin-field"
              />
              <button type="button" onClick={handleAddTag} className="tv-btn tv-btn--sm" style={{ minHeight: 48 }}>
                Add tag
              </button>
            </div>
            {formData.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {formData.tags.map((tag) => (
                  <span key={tag} className="blog-tag">
                    {tag}
                    <AdminIconButton title={`Remove ${tag}`} onClick={() => handleRemoveTag(tag)}>
                      <X className="h-4 w-4" />
                    </AdminIconButton>
                  </span>
                ))}
              </div>
            ) : (
              <p className="admin-meta">No tags yet</p>
            )}
          </AdminSection>

          <AdminSection title="Publishing">
            <label className="blog-check">
              <input type="checkbox" name="featured" checked={formData.featured} onChange={handleChange} />
              <span>Featured post</span>
            </label>

            <label className="blog-check">
              <input type="checkbox" name="isScheduled" checked={formData.isScheduled} onChange={handleChange} />
              <span>Schedule for later</span>
            </label>

            {formData.isScheduled && (
              <>
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  value={formData.scheduledAt}
                  onChange={handleChange}
                  min={(() => {
                    const n = new Date();
                    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}T${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
                  })()}
                  aria-label="Schedule for later"
                  aria-invalid={Boolean(validationErrors.scheduledAt)}
                  className="admin-field mt-1"
                />
                <AdminFieldError>{validationErrors.scheduledAt}</AdminFieldError>
              </>
            )}
          </AdminSection>
        </aside>
      </div>
    </AdminShell>
  );
};

export default BlogPostForm;
