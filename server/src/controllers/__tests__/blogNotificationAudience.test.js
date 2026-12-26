'use strict';

const express = require('express');
const request = require('supertest');
const User = require('../../models/User');
const Subscriber = require('../../models/Subscriber');
const BlogPost = require('../../models/BlogPost');

jest.mock('../../services/resendEmailService', () => ({
  sendBlogNotification: jest.fn().mockResolvedValue(undefined),
  sendNewsletterConfirmation: jest.fn().mockResolvedValue(undefined),
}));

const emailService = require('../../services/resendEmailService');
const { sendBlogNotifications } = require('../blogController');

const createPost = (overrides = {}) => BlogPost.create({
  title: 'Public post',
  excerpt: 'Excerpt',
  content: 'Content',
  author: 'TrailVerse',
  status: 'published',
  ...overrides,
});

const createUser = (email, blogNotifications = true) => User.create({
  name: 'Blog User',
  email,
  password: 'password123',
  emailNotifications: { blogNotifications },
});

const createSignup = (email, overrides = {}) => Subscriber.create({
  email,
  status: 'subscribed',
  confirmed: true,
  confirmedAt: new Date(),
  source: 'newsletter-page',
  ...overrides,
});

const recipients = () => emailService.sendBlogNotification.mock.calls.map(([to]) => to);
const emailed = () => recipients().map(({ email }) => email).sort();

describe('sendBlogNotifications audience', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RESEND_API_KEY = 'test-resend-key';
    process.env.EMAIL_FROM_ADDRESS = 'noreply@example.com';
    emailService.sendBlogNotification.mockResolvedValue(undefined);
  });

  test('emails accounts with blog emails on and confirmed newsletter signups', async () => {
    await createUser('account@example.com');
    await createSignup('signup@example.com');

    await sendBlogNotifications(await createPost());

    expect(emailed()).toEqual(['account@example.com', 'signup@example.com']);
  });

  test('emails confirmed signups when no account wants blog emails', async () => {
    await createSignup('signup@example.com');

    await sendBlogNotifications(await createPost());

    expect(emailed()).toEqual(['signup@example.com']);
  });

  test('leaves out pending, unsubscribed and suppressed signups', async () => {
    await createSignup('pending@example.com', { status: 'pending', confirmed: false });
    await createSignup('left@example.com', { status: 'unsubscribed', confirmed: false });
    await createSignup('left-stale-flag@example.com', { status: 'unsubscribed' });
    await createSignup('bounced@example.com', { status: 'suppressed' });
    await createSignup('bounced-stale-status@example.com', { suppressedAt: new Date() });

    await sendBlogNotifications(await createPost());

    expect(emailService.sendBlogNotification).not.toHaveBeenCalled();
  });

  test('a signup from before status existed counts only when confirmed', async () => {
    await Subscriber.collection.insertMany([
      { email: 'legacy-yes@example.com', confirmed: true, confirmToken: 'c1', unsubscribeToken: 'u1' },
      { email: 'legacy-no@example.com', confirmed: false, confirmToken: 'c2', unsubscribeToken: 'u2' },
    ]);

    await sendBlogNotifications(await createPost());

    expect(emailed()).toEqual(['legacy-yes@example.com']);
  });

  test('someone on both lists gets one email, as an account', async () => {
    const user = await createUser('both@example.com');
    await createSignup('both@example.com');

    await sendBlogNotifications(await createPost());

    expect(recipients()).toHaveLength(1);
    expect(String(recipients()[0]._id)).toBe(String(user._id));
  });

  test.each([
    ['blogNotifications off', { blogNotifications: false }],
    ['legacy boolean off', false],
  ])('an account with %s is not emailed through its newsletter signup', async (_label, stored) => {
    const user = await createUser('off@example.com');
    await User.collection.updateOne({ _id: user._id }, { $set: { emailNotifications: stored } });
    await createSignup('off@example.com');

    await sendBlogNotifications(await createPost());

    expect(emailService.sendBlogNotification).not.toHaveBeenCalled();
  });

  test('the unsubscribe link each signup gets takes them off the next post', async () => {
    await createSignup('stays@example.com');
    await createSignup('leaves@example.com');
    await sendBlogNotifications(await createPost({ title: 'First post' }));

    const { unsubscribeUrl } = recipients().find(({ email }) => email === 'leaves@example.com');
    const app = express().use('/api/subscribers', require('../../routes/subscribers'));
    const res = await request(app).get(new URL(unsubscribeUrl).pathname);
    expect(res.headers.location).toBe('/newsletter?unsubscribed=true');

    emailService.sendBlogNotification.mockClear();
    await sendBlogNotifications(await createPost({ title: 'Second post' }));
    expect(emailed()).toEqual(['stays@example.com']);
  });

  test('one failed address does not stop the rest, and still waits for the rate limit', async () => {
    await createUser('fails@example.com');
    await createSignup('next@example.com');
    const times = [];
    emailService.sendBlogNotification.mockImplementation(async ({ email }) => {
      times.push(Date.now());
      if (email === 'fails@example.com') throw new Error('rejected');
    });

    await sendBlogNotifications(await createPost());

    expect(emailed()).toEqual(['fails@example.com', 'next@example.com']);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(590);
  });

  test('a post is emailed once, even when two sends start together', async () => {
    await createSignup('signup@example.com');
    const post = await createPost();

    await Promise.all([sendBlogNotifications(post), sendBlogNotifications(post)]);
    await sendBlogNotifications(post);

    expect(emailed()).toEqual(['signup@example.com']);
  });

  test('a post marked as already notified emails nobody', async () => {
    await createSignup('signup@example.com');

    await sendBlogNotifications(await createPost({ notificationSentAt: new Date() }));

    expect(emailService.sendBlogNotification).not.toHaveBeenCalled();
  });
});
