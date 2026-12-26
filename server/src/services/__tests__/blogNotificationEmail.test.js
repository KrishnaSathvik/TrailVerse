'use strict';

const path = require('path');
const { execFileSync } = require('child_process');

const UNSUBSCRIBE_URL = 'https://www.example.com/api/subscribers/unsubscribe/token-1';

// The templates are JSX that production compiles with @babel/register, which
// Jest's module runtime cannot load. Render them in plain Node instead, with a
// fake Resend client, so nothing is sent.
const script = `
  console.log = () => {};
  const emailService = require('./src/services/resendEmailService');
  const sent = [];
  emailService.__setResendConstructorForTests(function FakeResend() {
    this.emails = { send: async (email) => { sent.push(email); return { data: {}, error: null }; } };
  });
  const post = { title: 'Zion in winter', slug: 'zion-in-winter', excerpt: 'Quiet trails.' };
  (async () => {
    await emailService.sendBlogNotification({ email: 'signup@example.com', unsubscribeUrl: '${UNSUBSCRIBE_URL}' }, post);
    await emailService.sendBlogNotification({ email: 'account@example.com', name: 'Ann' }, post);
    await emailService.sendNewsletterConfirmation({ email: 'new@example.com', confirmUrl: 'https://www.example.com/c' });
    process.stdout.write(JSON.stringify(sent));
  })().catch((error) => { console.error(error); process.exitCode = 1; });
`;

describe('blog and newsletter emails', () => {
  let toSignup;
  let toAccount;
  let confirmation;

  beforeAll(() => {
    const output = execFileSync(process.execPath, ['-e', script], {
      cwd: path.resolve(__dirname, '../../..'),
      env: { ...process.env, RESEND_API_KEY: 'test-resend-key' },
      encoding: 'utf8',
    });
    [toSignup, toAccount, confirmation] = JSON.parse(output);
  }, 60000);

  test('a newsletter signup gets their own unsubscribe link', () => {
    expect(toSignup.to).toBe('signup@example.com');
    expect(toSignup.html).toContain(`href="${UNSUBSCRIBE_URL}"`);
    expect(toSignup.html).not.toContain('href="https://nationalparksexplorerusa.com/unsubscribe"');
  });

  test('an account keeps the email preferences link', () => {
    expect(toAccount.html).toContain('href="https://nationalparksexplorerusa.com/unsubscribe"');
  });

  test('the confirmation email promises new blog posts, not a weekly pick', () => {
    expect(confirmation.html).toContain('each new post from the TrailVerse blog');
    expect(confirmation.html).not.toContain('each week');
  });
});
