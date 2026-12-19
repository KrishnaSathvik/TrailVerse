/**
 * Dec 19 audit: topic searches ("caves", "civil war battlefields") listed only the
 * parks whose name held the exact typed word.
 */
const { createCanonicalPark } = require('../../catalog/canonicalPark');
const { filterParksBySearchQuery } = require('../parkSearchQuery');
const { singularForm, haystackMatchesToken } = require('../../catalog/searchTokens');

function mockPark(id, name, description = '', activities = []) {
  return createCanonicalPark({
    id, name, states: 'US', category: 'other', source: 'nps', description, activities,
    sourceRecord: { parkCode: id, fullName: name, designation: '' },
  });
}

const catalog = [
  mockPark('orca', 'Oregon Caves National Monument & Preserve', 'Marble halls deep in the Siskiyou Mountains.'),
  mockPark('maca', 'Mammoth Cave National Park', 'The longest known cave system in the world.'),
  mockPark('cave', 'Carlsbad Caverns National Park', 'Over 119 caves formed when sulfuric acid dissolved limestone.'),
  mockPark('wica', 'Wind Cave National Park', 'One of the longest caves and mixed-grass prairie above.'),
  mockPark('bicr', 'Birmingham Civil Rights National Monument', 'In 1963, images of police dogs unleashed against protesters.'),
  mockPark('gett', 'Gettysburg National Military Park', 'The Civil War battle of Gettysburg was a turning point in the war.'),
  mockPark('anti', 'Antietam National Battlefield', 'The bloodiest one-day battle in American history, in the Civil War.'),
  mockPark('grte', 'Grand Teton National Park', 'Mountains and wildlife near Jackson.'),
  mockPark('grca', 'Grand Canyon National Park', 'Iconic canyon views.'),
];

describe('topic searches find every park that fits, not only exact names', () => {
  test('singular forms', () => {
    expect(['caves', 'beaches', 'battlefields', 'canyonlands', 'glass', 'cactus', 'valleys'].map(singularForm))
      .toEqual(['cave', 'beach', 'battlefield', 'canyonland', 'glass', 'cactus', 'valley']);
    expect(haystackMatchesToken('a long sandy beach', 'beaches')).toBe(true);
    expect(haystackMatchesToken('acadian history', 'acadia')).toBe(false);
  });

  test('"caves" lists every cave park', () => {
    const ids = filterParksBySearchQuery(catalog, 'caves').map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['orca', 'maca', 'cave', 'wica']));
  });

  test('"civil war battlefields" leads with Civil War battlefields, not a name sharing one word', () => {
    const ids = filterParksBySearchQuery(catalog, 'civil war battlefields').map((p) => p.id);
    expect(ids.slice(0, 2).sort()).toEqual(['anti', 'gett']);
    expect(ids).toContain('bicr');
  });

  test('a park name still lists only parks so named', () => {
    expect(filterParksBySearchQuery(catalog, 'grand te')[0].id).toBe('grte');
    expect(filterParksBySearchQuery(catalog, 'wind cave').map((p) => p.id)).toEqual(['wica']);
  });
});
