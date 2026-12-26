jest.mock('../../models/Testimonial', () => ({ find: jest.fn() }));
const Testimonial = require('../../models/Testimonial');
const { getTestimonials } = require('../testimonialController');

const run = async (user, query = {}) => {
  const chain = { sort: jest.fn(() => chain), limit: jest.fn().mockResolvedValue([]) };
  chain.populate = jest.fn(() => chain);
  Testimonial.find.mockReturnValue(chain);
  const res = { status: jest.fn(() => res), json: jest.fn() };
  const next = jest.fn();
  await getTestimonials({ query, user }, res, next);
  expect(next).not.toHaveBeenCalled();
  return { filter: Testimonial.find.mock.calls.at(-1)[0], fields: chain.populate.mock.calls[0][1] };
};

describe('getTestimonials', () => {
  it.each([
    ['a guest', null],
    ['a member', { role: 'user' }],
  ])('gives %s approved stories only, without emails, whatever the query asks', async (_label, user) => {
    for (const approved of [undefined, '', 'false', 'true']) {
      const { filter, fields } = await run(user, { approved });
      expect(filter.approved).toBe(true);
      expect(fields).not.toContain('email');
    }
  });

  it('lets an admin list everything, with the sender', async () => {
    const { filter, fields } = await run({ role: 'admin' }, { approved: '' });
    expect(filter).toEqual({});
    expect(fields).toContain('email');
  });
});
