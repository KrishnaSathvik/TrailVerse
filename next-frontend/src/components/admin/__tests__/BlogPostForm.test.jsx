import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ createPost: vi.fn(), updatePost: vi.fn(), getPostById: vi.fn(), push: vi.fn(), toast: vi.fn() }));
const router = { push: mocks.push };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/admin/blog/new' }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/services/blogService', () => ({ default: mocks }));
vi.mock('@/services/imageUploadService', () => ({ default: {} }));
vi.mock('@components/admin/AdminRoute', () => ({ default: ({ children }) => children }));
vi.mock('@components/ModernRichTextEditor', () => ({
  default: ({ value, onChange }) => <textarea aria-label="Body" value={value} onChange={(event) => onChange(event.target.value)} />,
}));

import BlogPostForm from '../BlogPostForm';

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
const importFile = (container, text) => {
  const input = container.querySelector('input[accept=".md,.markdown"]');
  fireEvent.change(input, { target: { files: [new File([text], 'post.md')] } });
};
const MD = '---\ntitle: "America\'s Park"\nslug: "the-park"\nexcerpt: "Short."\nmetaDescription: "Meta."\ncategory: "national-parks"\ntags: ["a", "b"]\n---\nBody text';

describe('BlogPostForm', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.createPost.mockResolvedValue({});
  });
  afterEach(cleanup);

  test('saves a draft with only a title, and leaves the category open', async () => {
    render(<BlogPostForm mode="create" />);
    type('Post title', 'Zion in winter');
    press('Save draft');
    await waitFor(() => expect(mocks.createPost).toHaveBeenCalledTimes(1));
    expect(mocks.createPost.mock.calls[0][0]).toMatchObject({
      title: 'Zion in winter', slug: 'zion-in-winter', status: 'draft', category: null, excerpt: '', content: '',
    });
  });

  test('says what is missing beside the buttons and sends nothing', () => {
    render(<BlogPostForm mode="create" />);
    press('Save draft');
    expect(screen.getByRole('alert').textContent).toBe('To save a draft, add a title.');
    type('Post title', 'Zion');
    expect(screen.getByRole('alert').textContent).toBe('');
    press('Publish');
    expect(screen.getByRole('alert').textContent).toBe('Before this can go out, add an excerpt, the article text and a category.');
    expect(mocks.createPost).not.toHaveBeenCalled();
  });

  test('shows why the server refused and keeps the text in the browser', async () => {
    mocks.createPost.mockRejectedValue({ response: { status: 400, data: { fields: ['category'] } } });
    render(<BlogPostForm mode="create" />);
    type('Post title', 'Zion');
    press('Save draft');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Check the category/));
    expect(JSON.parse(window.localStorage.getItem('blog_draft_new')).title).toBe('Zion');
    expect(mocks.push).not.toHaveBeenCalled();
  });

  test('a draft with a future schedule still has to be a whole post', () => {
    render(<BlogPostForm mode="create" />);
    type('Post title', 'Zion');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Schedule for later' }));
    fireEvent.change(screen.getByLabelText('Schedule for later', { selector: '[type="datetime-local"]' }), { target: { value: '2999-01-01T10:00' } });
    press('Save draft');
    expect(screen.getByRole('alert').textContent).toMatch(/Before this can go out/);
    expect(mocks.createPost).not.toHaveBeenCalled();
  });

  test('imports the details of a .md file, and the title no longer changes its slug', async () => {
    const { container } = render(<BlogPostForm mode="create" />);
    importFile(container, MD);
    await waitFor(() => expect(screen.getByLabelText('Post title').value).toBe("America's Park"));
    type('Post title', "America's New Park");
    press('Save draft');
    await waitFor(() => expect(mocks.createPost).toHaveBeenCalled());
    expect(mocks.createPost.mock.calls[0][0]).toMatchObject({
      title: "America's New Park", slug: 'the-park', excerpt: 'Short.', metaDescription: 'Meta.',
      category: 'national-parks', tags: ['a', 'b'], content: '<p>Body text</p>', status: 'draft',
    });
  });

  test('asks before a file replaces what is written', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { container } = render(<BlogPostForm mode="create" />);
    type('Post title', 'Mine');
    importFile(container, MD);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(screen.getByLabelText('Post title').value).toBe('Mine');
    confirm.mockReturnValue(true);
    importFile(container, MD);
    await waitFor(() => expect(screen.getByLabelText('Post title').value).toBe("America's Park"));
    confirm.mockRestore();
  });

  test('a draft saved without a category opens with none picked', async () => {
    mocks.getPostById.mockResolvedValue({ title: 'Zion', slug: 'zion', status: 'draft', category: null });
    render(<BlogPostForm mode="edit" postId="1" />);
    await waitFor(() => expect(screen.getByLabelText('Category').value).toBe(''));
    press('Publish');
    expect(screen.getByRole('alert').textContent).toMatch(/a category/);
    expect(mocks.updatePost).not.toHaveBeenCalled();
  });
});
