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

describe('NPS topics and designations count in topic searches', () => {
  function npsPark(code, fullName, designation, description, topics) {
    const { npsRecordToCanonical } = require('../../adapters/npsParkAdapter');
    return npsRecordToCanonical({ parkCode: code, fullName, designation, description, states: 'US',
      activities: [], topics: topics.map((name) => ({ name })) });
  }
  const parks = [
    npsPark('abli', 'Abraham Lincoln Birthplace National Historical Park', 'National Historical Park',
      'Birthplace of the president who led the nation through the Civil War.', ['Presidents', 'Birthplaces']),
    npsPark('anti', 'Antietam National Battlefield', 'National Battlefield',
      'The bloodiest one-day battle in American history.', ['Battlefields', 'Civil War', 'Wars and Conflicts']),
    npsPark('gett', 'Gettysburg National Military Park', 'National Military Park',
      'The Battle of Gettysburg was a turning point in the Civil War.', ['Battlefields', 'Civil War']),
    npsPark('vick', 'Vicksburg National Military Park', 'National Military Park',
      'The site of the Civil War Battle of Vicksburg.', ['Civil War', 'Military']),
    npsPark('havo', 'Hawaii Volcanoes National Park', 'National Park', 'Two active volcanoes.', ['Volcanoes']),
    npsPark('yell', 'Yellowstone National Park', 'National Park', 'Geysers and hot springs.', ['Volcanoes', 'Geothermal']),
    npsPark('glac', 'Glacier National Park', 'National Park', 'Peaks and lakes.', ['Glaciers']),
  ];

  test('battlefields NPS tags or describes as battles lead, ahead of a site that only mentions the war', () => {
    const ids = filterParksBySearchQuery(parks, 'civil war battlefields').map((p) => p.id);
    expect(ids.slice(0, 3).sort()).toEqual(['anti', 'gett', 'vick']);
    expect(ids.indexOf('abli')).toBeGreaterThan(2);
  });

  test('volcanoes finds every park NPS tags with the topic', () => {
    const ids = filterParksBySearchQuery(parks, 'volcanoes').map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['havo', 'yell']));
    expect(ids).not.toContain('glac');
  });
});

describe('a whole NPS topic named in the query', () => {
  const { npsRecordToCanonical } = require('../../adapters/npsParkAdapter');
  const mk = (code, fullName, designation, description, topics) => npsRecordToCanonical({
    parkCode: code, fullName, designation, description, states: 'US', activities: [],
    topics: topics.map((name) => ({ name })) });
  const parks = [
    mk('wjc', 'President William Jefferson Clinton Birthplace Home National Historic Site', 'National Historic Site',
      'His first home.', ['Presidents']),
    mk('hstr', 'Harry S Truman National Historic Site', 'National Historic Site', 'The family farm.', ['Presidents']),
    mk('wica', 'Wind Cave National Park', 'National Park', 'Prairie above.', ['Caves, Caverns and Karst']),
    mk('glac', 'Glacier National Park', 'National Park', 'A home for grizzlies.', ['Glaciers']),
  ];

  test('keeps every site NPS tags with that topic, even when one name fully matches', () => {
    const ids = filterParksBySearchQuery(parks, 'presidents homes').map((p) => p.id);
    expect(ids[0]).toBe('wjc');
    expect(ids).toContain('hstr');
    expect(ids).not.toContain('glac');
  });

  test('a topic listed with others ("Caves, Caverns and Karst") counts for each', () => {
    expect(filterParksBySearchQuery(parks, 'karst').map((p) => p.id)).toEqual(['wica']);
  });
});

test('each ranked park carries its relevance score to the API', () => {
  const { canonicalToApiPark } = require('../../adapters/npsParkAdapter');
  const [first] = filterParksBySearchQuery(catalog, 'caves');
  expect(typeof first.searchScore).toBe('number');
  expect(canonicalToApiPark(first).searchScore).toBe(first.searchScore);
});

test('editorial pins keep their place when results are sorted by score', () => {
  const { applyPinnedParksToResults } = require('../parkSearchQuery');
  const ranked = filterParksBySearchQuery(catalog, 'caves');
  const out = applyPinnedParksToResults(ranked, catalog, ['grte', 'wica'], 'caves');
  const byScore = [...out].sort((a, b) => b.searchScore - a.searchScore).map((p) => p.id);
  expect(byScore.slice(0, 2)).toEqual(['grte', 'wica']);
});

describe('a site that is the thing outranks one NPS only tags with it', () => {
  const { npsRecordToCanonical } = require('../../adapters/npsParkAdapter');
  const mk = (code, fullName, designation, description, topics) => npsRecordToCanonical({
    parkCode: code, fullName, designation, description, states: 'US', activities: [],
    topics: topics.map((name) => ({ name })) });
  const parks = [
    mk('care', 'Capitol Reef National Park', 'National Park', 'Old lava flows cap the reef.', ['Volcanoes', 'Geology']),
    mk('chir', 'Chiricahua National Park', 'National Park', 'Rock spires from an old eruption.', ['Volcanoes']),
    mk('cavo', 'Capulin Volcano National Monument', 'National Monument', 'A cinder cone volcano.', ['Volcanoes']),
    mk('pinn', 'Pinnacles National Park', 'National Park', 'Home to condors.', ['Presidents', 'Birds']),
    mk('liho', 'Lincoln Home National Historic Site', 'National Historic Site',
      'The only home Lincoln ever owned.', ['Presidents']),
    mk('arpo', 'Arkansas Post National Memorial', 'National Memorial',
      'A trading post and the site of a Civil War battle.', ['Battlefields', 'Civil War']),
    mk('guis', 'Gulf Islands National Seashore', 'National Seashore',
      'Beaches and forts used in the Civil War.', ['Battlefields', 'Civil War', 'Beaches']),
    mk('anti', 'Antietam National Battlefield', 'National Battlefield',
      'The bloodiest one-day battle of the Civil War.', ['Battlefields', 'Civil War']),
    mk('gett', 'Gettysburg National Military Park', 'National Military Park',
      'The Battle of Gettysburg was a turning point in the Civil War.', ['Battlefields', 'Civil War']),
  ];
  const ids = (q) => filterParksBySearchQuery(parks.map((p) => ({ ...p })), q).map((p) => p.id);

  test('"volcanoes" leads with the volcano, then the parks NPS tags with volcanoes', () => {
    expect(ids('volcanoes')[0]).toBe('cavo');
    expect(ids('volcanoes')).toEqual(expect.arrayContaining(['care', 'chir']));
  });

  test('"volcanoes" matches the word volcano, and "canoes" still matches canoe', () => {
    expect(haystackMatchesToken('a cinder cone volcano', 'volcanoes')).toBe(true);
    expect(haystackMatchesToken('rent a canoe', 'canoes')).toBe(true);
  });

  test('"presidents homes" puts a president\'s home ahead of a park tagged with presidents', () => {
    const order = ids('presidents homes');
    expect(order.indexOf('liho')).toBeLessThan(order.indexOf('pinn'));
  });

  test('"civil war battlefields" puts battlefield parks, military parks included, first', () => {
    const order = ids('civil war battlefields');
    expect(order.slice(0, 2).sort()).toEqual(['anti', 'gett']);
    expect(order).toEqual(expect.arrayContaining(['arpo', 'guis']));
  });
});
