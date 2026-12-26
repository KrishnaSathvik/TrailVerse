'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../../services/resendEmailService', () => ({
  sendUnsubscribeConfirmation: jest.fn().mockResolvedValue(undefined),
  sendBlogNotification: jest.fn().mockResolvedValue(undefined),
}));

const User = require('../../models/User');
const BlogPost = require('../../models/BlogPost');
const emailService = require('../../services/resendEmailService');
const { sendBlogNotifications } = require('../../controllers/blogController');

const EMAIL = 'account@example.com';
const app = express().use(express.json()).use('/api/email', require('../emailRoutes'));

async function accountStoring(emailNotifications) {
  const user = await User.create({ name: 'Ann', email: EMAIL, password: 'password123' });
  await User.collection.updateOne({ _id: user._id }, { $set: { emailNotifications } });
  return user;
}

const stored = async () => (await User.collection.findOne({ email: EMAIL })).emailNotifications;

async function emailedAboutNextPost() {
  process.env.RESEND_API_KEY = 'test-resend-key';
  process.env.EMAIL_FROM_ADDRESS = 'noreply@example.com';
  emailService.sendBlogNotification.mockClear();
  await sendBlogNotifications(await BlogPost.create({
    title: 'Next post', excerpt: 'Excerpt', content: 'Content', author: 'TrailVerse', status: 'published',
  }));
  return emailService.sendBlogNotification.mock.calls.length === 1;
}

// The exact requests the profile and /unsubscribe pages send.
const profileSwitch = (on) => request(app).put(`/api/email/preferences/${EMAIL}`).send({ emailNotifications: on });
const savePreferences = (on) => request(app).post('/api/email/preferences')
  .send({ email: EMAIL, preferences: { blogNotifications: on } });
const unsubscribeFromAll = () => request(app).post('/api/email/unsubscribe').send({ email: EMAIL, type: 'all' });
const resubscribe = () => request(app).post('/api/email/resubscribe').send({ email: EMAIL });

const profileShows = async () =>
  (await request(app).get(`/api/email/preferences/${EMAIL}`)).body.data.emailNotifications;
const unsubscribePageShows = async () =>
  (await request(app).get('/api/email/preferences').query({ email: EMAIL })).body.data.emailNotifications;

describe('turning blog emails off and on', () => {
  describe.each([
    ['object', { blogNotifications: true }, { blogNotifications: false }],
    ['true/false', true, false],
  ])('account stored as %s', (_form, on, off) => {
    test.each([
      ['the profile switch', () => profileSwitch(false)],
      ['Save preferences', () => savePreferences(false)],
      ['Unsubscribe from all', unsubscribeFromAll],
    ])('%s turns them off, and every page shows it', async (_label, turnOff) => {
      await accountStoring(on);

      expect((await turnOff()).body.success).toBe(true);

      expect(await stored()).toEqual({ blogNotifications: false });
      expect(await profileShows()).toBe(false);
      expect(await unsubscribePageShows()).toEqual({ blogNotifications: false });
      expect(await emailedAboutNextPost()).toBe(false);
    });

    test.each([
      ['the profile switch', () => profileSwitch(true)],
      ['Save preferences', () => savePreferences(true)],
      ['Resubscribe', resubscribe],
    ])('%s turns them back on', async (_label, turnOn) => {
      await accountStoring(off);

      expect((await turnOn()).body.success).toBe(true);

      expect(await profileShows()).toBe(true);
      expect(await unsubscribePageShows()).toEqual({ blogNotifications: true });
      expect(await emailedAboutNextPost()).toBe(true);
    });

    test('the pages show the stored choice before anything changes', async () => {
      await accountStoring(off);

      expect(await profileShows()).toBe(false);
      expect(await unsubscribePageShows()).toEqual({ blogNotifications: false });
    });
  });

  test('an account can still be saved after unsubscribing', async () => {
    const { _id } = await accountStoring({ blogNotifications: true });
    await unsubscribeFromAll();

    const user = await User.findById(_id);
    user.bio = 'Hiker';
    await user.save();

    expect(await stored()).toEqual({ blogNotifications: false });
  });

  test('a request without an on/off value is an error, not a false success', async () => {
    await accountStoring({ blogNotifications: true });

    const res = await request(app).post('/api/email/preferences').send({ email: EMAIL, preferences: {} });

    expect(res.body.success).toBe(false);
    expect(await stored()).toEqual({ blogNotifications: true });
  });
});
