import { describe, expect, it } from 'vitest';
import robots from '../robots';

describe('robots.txt', () => {
  const rules = robots().rules;
  const general = rules.find((rule) => rule.userAgent === '*');

  it('lets Google crawl shared Trailie chats so it can read their noindex', () => {
    expect(general.disallow).not.toContain('/plan-ai/shared/');
  });

  it('keeps private guest chats and the API out of crawls', () => {
    expect(general.disallow).toContain('/plan-ai/guest/');
    expect(general.disallow).toContain('/api/');
  });

  it('keeps React Server Component payloads out of crawls without blocking pages or static files', () => {
    expect(general.disallow).toContain('/*?_rsc=');
    expect(general.disallow).toContain('/*&_rsc=');
    expect(general.disallow).not.toContain('/_next/static/');
    expect(general.disallow).not.toContain('/_next/');
    expect(general.allow).toBe('/');
  });
});
