'use strict';
const {createNamedPlaceEvidenceProvider}=require('../providers/namedPlaceEvidenceProvider');
const {matchName}=require('../providers/namedPlaceEquivalence');
const anchor={source:'nps',parkCode:'brca',sourceId:'nps:park:brca',name:'Bryce Canyon National Park',shortName:'Bryce Canyon',country:'US',states:['UT']};
const point=(name,id='id',state='UT')=>({name,place_id:id,types:['point_of_interest'],address_components:[{short_name:'US',types:['country']},{short_name:state,types:['administrative_area_level_1']}],geometry:{location:{lat:37.6,lng:-112.2}},formatted_address:'Utah'});
test('verified qualifier is exact equivalence, not fuzzy similarity',()=>{
 expect(matchName('Sunrise Point',point('Bryce Canyon National Park Sunrise Point'),[anchor]).type).toBe('contextual_exact');
 expect(matchName('Bryce Canyon Visitor Center',point('Bryce Canyon National Park Visitor Center'),[anchor]).type).toBe('contextual_exact');
 expect(matchName('Sunrise Point',point('Bryce Canyon National Park Sunrise Point'),[]).type).toBe('none');
 expect(matchName('Sunrise Point',point('Bryce Canyon National Park Sunrise Point','id','CA'),[anchor]).type).toBe('none');
 expect(matchName('Sunrise Point',point('Sunrise Viewpoint'),[anchor]).type).toBe('none');
});
test('harmless apostrophe differences normalize exactly',()=>{
 expect(matchName('Pa’rus Trail',point("Pa'rus Trail"),[]).type).toBe('normalized_exact');
});
test('verified park qualifiers work on either side without weakening identity or geography',()=>{
 expect(matchName('Bryce Canyon Sunrise Point',point('Sunrise Point'),[anchor]).type).toBe('contextual_exact');
 expect(matchName('Sunrise Point Bryce Canyon National Park',point('Sunrise Point'),[anchor]).type).toBe('contextual_exact');
 expect(matchName('Bryce Canyon Sunrise Point',point('Sunrise Point'),[]).type).toBe('none');
 expect(matchName('Bryce Canyon Sunrise Point',point('Sunrise Point','id','CA'),[anchor]).type).toBe('none');
 expect(matchName('Bryce Canyon Sunrise Point',point('Sunrise Point Trailhead'),[anchor]).type).toBe('none');
 expect(matchName('Sunrise Point and Sunset Point',point('Sunrise Point'),[anchor]).type).toBe('none');
});
test('trip prose is never appended to the identity search',()=>{
 const p=createNamedPlaceEvidenceProvider();
 expect(p.buildRequest({entity:{displayName:'Springdale'},queryProvenance:{destinationNames:['Zion and Bryce via Las Vegas'],contextualRegions:[{name:'Utah'}]}}).parameters.query).toBe('Springdale');
});
test.each(['a short loop near the visitor center','a hotel in Springdale','a nice lunch stop','scenic area near Bryce'])('vague instruction stays unresolved: %s',async name=>{
 const lookup=jest.fn();const p=createNamedPlaceEvidenceProvider({catalog:{},lookup});
 const r=await p.fetch(p.buildRequest({entity:{displayName:name}}));
 expect(r.raw).toBeNull();expect(r.metadata.unresolvedReason).toBe('descriptive_place_instruction');expect(lookup).not.toHaveBeenCalled();
});
test('official structured identity wins before Google',async()=>{
 const lookup=jest.fn();const officialLookup=jest.fn(async()=>[{...point('Bryce Canyon National Park Sunrise Point','nps:place:123'),officialParkCode:'brca',officialUrl:'https://www.nps.gov/places/example.htm'}]);
 const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup});
 const r=await p.fetch(p.buildRequest({entity:{displayName:'Sunrise Point'},queryProvenance:{destinationAnchors:[anchor]}}));
 expect(r.raw).toMatchObject({canonicalId:'nps:place:123',source:'nps'});expect(lookup).not.toHaveBeenCalled();
 expect(p.normalize(r.raw,p.buildRequest({entity:{displayName:'Sunrise Point'}}),r.metadata)[0].source.sourceClass).toBe('official_owner');
});
test('two official exact identities remain ambiguous',async()=>{
 const lookup=jest.fn();const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>['a','b'].map(id=>({...point('Sunrise Point',id),officialParkCode:'brca'}))});
 const r=await p.fetch(p.buildRequest({entity:{displayName:'Sunrise Point'},queryProvenance:{destinationAnchors:[anchor]}}));
 expect(r.raw).toBeNull();expect(r.metadata.unresolvedReason).toBe('ambiguous_identity');expect(lookup).not.toHaveBeenCalled();
});
test('official corpus admits places with owned coordinates, not activity/article titles',async()=>{
 const {createOfficialRecordsLookup}=require('../providers/namedPlaceOfficialRecords');
 const service={getParkPlacesEvidence:jest.fn(async()=>({observedAt:new Date().toISOString(),data:{thingstodo:[{id:'article',title:'Sunrise Point',latitude:'37',longitude:'-112'}],places:[{id:'real',title:'Sunrise Point',latitude:'37',longitude:'-112',url:'https://www.nps.gov/places/sunrise.htm'},{id:'missing',title:'A place'}]}}))};
 const lookup=createOfficialRecordsLookup({service:()=>service});
 const rows=await lookup([anchor]);expect(rows).toHaveLength(1);expect(rows[0].place_id).toBe('nps:place:real');
});
test('unverified anchor cannot establish contextual equivalence through resolver',async()=>{
 const p=createNamedPlaceEvidenceProvider({catalog:{},officialLookup:jest.fn(),lookup:async()=>[point('Bryce Canyon National Park Sunrise Point')]});
 const r=await p.fetch(p.buildRequest({entity:{displayName:'Sunrise Point'},queryProvenance:{destinationAnchors:[{...anchor,source:'model'}]}}));
 expect(r.raw).toBeNull();expect(r.metadata.candidateDiagnostics[0].nameMatchType).toBe('none');
});
describe('official aspect records recover a named area without guessing',()=>{
 const yell={source:'nps',parkCode:'yell',sourceId:'nps:park:yell',name:'Yellowstone National Park',shortName:'Yellowstone',country:'US',states:['WY','MT','ID']};
 const official=(title,id,lat,lng)=>({name:title,place_id:`nps:place:${id}`,types:['point_of_interest'],officialParkCode:'yell',officialUrl:`https://www.nps.gov/places/${id}.htm`,
  address_components:[{short_name:'US',types:['country']}],geometry:{location:{lat,lng}},formatted_address:'WY, MT, ID'});
 const lamar=[official('Lamar Valley - Wildlife Watching','ww',44.914485,-110.268815),official('Lamar Valley - Wolf Watching','wolf',44.869164,-110.166472),
  official('Lamar Valley at Crystal Creek','cc',44.911769,-110.327838),official('Lamar River Bridge','bridge',44.91541,-110.322483)];
 test('clustered "<name> - aspect" records resolve to the official record nearest their centre',async()=>{
  const lookup=jest.fn();const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>lamar});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lamar Valley'},queryProvenance:{destinationAnchors:[yell]}}));
  expect(lookup).not.toHaveBeenCalled();
  expect(r.raw).toMatchObject({name:'Lamar Valley',source:'nps',canonicalId:'nps:place:ww',sourceUrl:'https://www.nps.gov/places/ww.htm'});
  const [row]=p.normalize(r.raw,p.buildRequest({entity:{displayName:'Lamar Valley'}}),r.metadata);
  expect(row.source.sourceClass).toBe('official_owner');expect(row.claim.normalizedValue.requestedName).toBe('Lamar Valley');
 });
 test('aspect records spread far apart stay unresolved',async()=>{
  const lookup=jest.fn(async()=>[]);const far=[official('Lamar Valley - North','n',44.9,-110.2),official('Lamar Valley - South','s',44.2,-110.9)];
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>far});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lamar Valley'},queryProvenance:{destinationAnchors:[yell]}}));
  expect(r.raw).toBeNull();
 });
 test('a longer name that merely starts with the request is not an aspect',async()=>{
  const lookup=jest.fn(async()=>[]);const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>[official('Lamar River Bridge','bridge',44.91541,-110.322483)]});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lamar River'},queryProvenance:{destinationAnchors:[yell]}}));
  expect(r.raw).toBeNull();
 });
});
describe('a named feature and a same-name town at the same spot are one place, not ambiguity',()=>{
 const glac={source:'nps',parkCode:'glac',sourceId:'nps:park:glac',name:'Glacier National Park',shortName:'Glacier',country:'US',states:['MT']};
 const g=(name,id,types,lat,lng)=>({name,place_id:id,types,address_components:[{short_name:'US',types:['country']},{short_name:'MT',types:['administrative_area_level_1']}],geometry:{location:{lat,lng}},formatted_address:'Montana'});
 test('the natural feature wins over a co-located locality of the same name',async()=>{
  const lookup=jest.fn(async()=>[g('Lake McDonald','lake',['establishment','natural_feature'],48.5832,-113.9256),g('Lake McDonald','town',['locality','political'],48.5787,-113.9226)]);
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>[]});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lake McDonald'},queryProvenance:{destinationAnchors:[glac],contextualRegions:[{code:'MT'}]}}));
  expect(r.raw).toMatchObject({canonicalId:'google:place:lake'});
 });
 test('two distinct features of the same name stay ambiguous',async()=>{
  const lookup=jest.fn(async()=>[g('Lake McDonald','a',['natural_feature'],48.58,-113.92),g('Lake McDonald','b',['natural_feature'],48.59,-113.93)]);
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>[]});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lake McDonald'},queryProvenance:{destinationAnchors:[glac],contextualRegions:[{code:'MT'}]}}));
  expect(r.raw).toBeNull();expect(r.metadata.unresolvedReason).toBe('ambiguous_identity');
 });
 test('a feature and a same-name town far apart stay ambiguous',async()=>{
  const lookup=jest.fn(async()=>[g('Lake McDonald','lake',['natural_feature'],48.58,-113.92),g('Lake McDonald','town',['locality','political'],47.0,-110.0)]);
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>[]});
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Lake McDonald'},queryProvenance:{destinationAnchors:[glac],contextualRegions:[{code:'MT'}]}}));
  expect(r.raw).toBeNull();
 });
});
describe('slow official NPS records do not starve the Google lookup',()=>{
 // Production 2026-11-14: Arches stops all came back deadline_or_cancelled with
 // querySent=null — the NPS places call used the whole 8s provider budget.
 const arch={source:'nps',parkCode:'arch',sourceId:'nps:park:arch',name:'Arches National Park',shortName:'Arches',country:'US',states:['UT']};
 const g=(name,id)=>({name,place_id:id,types:['establishment','natural_feature'],address_components:[{short_name:'US',types:['country']},{short_name:'UT',types:['administrative_area_level_1']}],geometry:{location:{lat:38.74,lng:-109.5}},formatted_address:'Utah'});
 test('a hung official lookup times out and Google resolves the place',async()=>{
  const lookup=jest.fn(async()=>[g('Delicate Arch','delicate')]);
  let officialSignal;
  const officialLookup=jest.fn((_a,{signal})=>{officialSignal=signal;return new Promise(()=>{});});
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup,officialTimeoutMs:20});
  const started=Date.now();
  const r=await p.fetch(p.buildRequest({entity:{displayName:'Delicate Arch'},queryProvenance:{destinationAnchors:[arch],contextualRegions:[{code:'UT'}]}}));
  expect(Date.now()-started).toBeLessThan(1000);
  expect(lookup).toHaveBeenCalled();
  expect(officialSignal.aborted).toBe(true);
  expect(r.raw).toMatchObject({canonicalId:'google:place:delicate'});
  expect(r.metadata.sourceAttempts).toEqual(expect.arrayContaining(['nps:timed_out','google']));
 });
 test('a caller abort still propagates instead of falling back',async()=>{
  const ac=new AbortController();
  const lookup=jest.fn(async()=>[]);
  const officialLookup=jest.fn((_a,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')))));
  const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup,officialTimeoutMs:5000});
  const pending=p.fetch(p.buildRequest({entity:{displayName:'Delicate Arch'},queryProvenance:{destinationAnchors:[arch]}}),{signal:ac.signal});
  ac.abort();
  await expect(pending).rejects.toThrow();
  expect(lookup).not.toHaveBeenCalled();
 });
});

describe('general name equivalences seen in planning-time legs (2026-12-01 eval)', () => {
  const at = (name, state = 'WA', country = 'US') => ({ name, place_id: 'p', types: ['locality', 'political'],
    address_components: [{ short_name: country, types: ['country'] }, { short_name: state, long_name: 'x', types: ['administrative_area_level_1'] }] });
  test('a US state qualifier matches only the candidate in that state', () => {
    expect(matchName('Port Angeles, Washington', at('Port Angeles'), []).type).toBe('state_qualified');
    expect(matchName('Portland, OR', at('Portland', 'OR'), []).type).toBe('state_qualified');
    expect(matchName('Portland, Oregon, USA', at('Portland', 'OR'), []).type).toBe('state_qualified');
    expect(matchName('Portland, Oregon', at('Portland', 'ME'), []).type).toBe('none');
    expect(matchName('Forks, Washington', at('Forks', 'WA', 'CA'), []).type).toBe('none');
    expect(matchName('Port Angeles, Washington', at('Port Townsend'), []).type).toBe('none');
    // Not a state: no qualifier semantics.
    expect(matchName('Hoh Rain Forest, Olympic', at('Hoh Rain Forest'), []).type).toBe('none');
  });
  test('before details exist, the base name nominates the candidate; with details the state must agree', () => {
    const noDetails = { name: 'Port Angeles', place_id: 'p', types: ['locality'] };
    expect(matchName('Port Angeles, Washington', noDetails, [], { requireGeography: false }).type).toBe('state_qualified');
    expect(matchName('Port Angeles, Washington', noDetails, []).type).toBe('none');
  });
  test('a trail is never its trailhead by name (relationship evidence required, docs/trailie-architecture.md)', () => {
    expect(matchName('Highline Trail', point('Highline Trail Trailhead'), []).type).toBe('none');
    expect(matchName('Grinnell Glacier Trail', point('Grinnell Glacier Trailhead'), []).type).toBe('none');
    expect(matchName('Highline Trail, Montana', point('Highline Trail Trailhead', 'id', 'MT'), []).type).toBe('none');
  });
  test('standard abbreviations are equivalent, but never a trailing street "St"', () => {
    expect(matchName('St. Mary Falls', point('Saint Mary Falls'), []).type).toBe('abbreviation_equivalent');
    expect(matchName('St. Mary Falls Trail', point('Saint Mary Falls Trailhead'), []).type).toBe('none');
    expect(matchName('Mt. Rainier', point('Mount Rainier'), []).type).toBe('abbreviation_equivalent');
    expect(matchName('Main St', point('Main Saint'), []).type).toBe('none');
    expect(matchName('St. Mary Falls', point('Saint Mary Lake'), []).type).toBe('none');
  });
});
describe('one place listed twice by Google is one identity, not ambiguity', () => {
 // Production 2026-12-16: "West Thumb Geyser Basin" came back as two Google place IDs
 // a short walk apart, so a traveler-required stop ended unresolved and unpinned.
 const yell={source:'nps',parkCode:'yell',sourceId:'nps:park:yell',name:'Yellowstone National Park',shortName:'Yellowstone',country:'US',states:['WY','MT','ID'],latitude:44.6,longitude:-110.5};
 const g=(name,id,types,lat,lng)=>({name,place_id:id,types,address_components:[{short_name:'US',types:['country']},{short_name:'WY',types:['administrative_area_level_1']}],geometry:{location:{lat,lng}},formatted_address:'Wyoming'});
 const basin='West Thumb Geyser Basin';
 const trailhead={name:'West Thumb Geyser Basin Trailhead',place_id:'nps:place:west-thumb-trailhead',types:['point_of_interest'],officialParkCode:'yell',officialUrl:'https://www.nps.gov/places/000/west-thumb-trailhead.htm',
  address_components:[{short_name:'US',types:['country']}],geometry:{location:{lat:44.4167,lng:-110.5735}},formatted_address:'WY, MT, ID'};
 const run=async(rows,{anchor=yell,official=[]}={})=>{
  const lookup=jest.fn(async()=>rows);const p=createNamedPlaceEvidenceProvider({catalog:{},lookup,officialLookup:async()=>official});
  const q=p.buildRequest({entity:{displayName:basin},queryProvenance:{destinationAnchors:[anchor],contextualRegions:[{code:'WY'}]}});
  const r=await p.fetch(q);return {...r,lookup,evidence:p.normalize(r.raw,q,r.metadata)};
 };
 test('two same-name listings ~150 m apart resolve to one pinned place, deterministically',async()=>{
  const a=g(basin,'ChIJSYRnLz_6UVMREEw4MzT4dCI',['establishment'],44.4187,-110.5745);
  const b=g(basin,'ChIJ5VEPQUf6UVMRQQb4a6gYd_k',['tourist_attraction','point_of_interest','establishment'],44.42005,-110.5745);
  for(const rows of [[a,b],[b,a]]){
   const r=await run(rows);
   expect(r.raw).toMatchObject({canonicalId:'google:place:ChIJ5VEPQUf6UVMRQQb4a6gYd_k',lat:44.42005,lon:-110.5745,source:'google'});
   expect(r.metadata.unresolvedReason).toBeNull();expect(r.metadata.alternatives).toEqual([]);
   expect(r.evidence).toHaveLength(1);
   expect(r.evidence[0].claim.normalizedValue).toMatchObject({name:basin,requestedName:basin,resolutionKind:'exact',latitude:44.42005,longitude:-110.5745});
   expect(r.metadata.candidateDiagnostics.find(d=>d.placeId===a.place_id).rejectionReason).toBe('colocated_duplicate_listing');
  }
  // Same types on both: the stable place-ID order decides, whatever the provider order.
  const c=g(basin,'ChIJSYRnLz_6UVMREEw4MzT4dCI',['point_of_interest'],44.4187,-110.5745);
  const d=g(basin,'ChIJ5VEPQUf6UVMRQQb4a6gYd_k',['point_of_interest'],44.42005,-110.5745);
  expect((await run([c,d])).raw.canonicalId).toBe((await run([d,c])).raw.canonicalId);
 });
 test('two same-name places 20 km apart stay ambiguous',async()=>{
  const r=await run([g(basin,'near',['tourist_attraction'],44.4187,-110.5745),g(basin,'far',['tourist_attraction'],44.5987,-110.5745)]);
  expect(r.raw).toBeNull();expect(r.metadata.unresolvedReason).toBe('ambiguous_identity');expect(r.evidence).toHaveLength(2);
  expect(r.evidence.every(e=>e.claim.normalizedValue.resolutionKind==='grounded_alternative')).toBe(true);
 });
 test('different names never merge, however close',async()=>{
  const r=await run([g('West Thumb Geyser Basin Trailhead','th',['point_of_interest'],44.4187,-110.5745),g('West Thumb Information Station','info',['point_of_interest'],44.4188,-110.5745)]);
  expect(r.raw).toBeNull();expect(r.evidence.every(e=>e.claim.normalizedValue.alternativeFor===basin)).toBe(true);
  // Both names are equivalent to the request (one by verified park qualifier) but not
  // to each other, so the listings are not merged into one identity.
  const q=await run([g(basin,'plain',['tourist_attraction'],44.4187,-110.5745),g(`Yellowstone National Park ${basin}`,'qualified',['tourist_attraction'],44.4188,-110.5745)]);
  expect(q.metadata.candidateDiagnostics.map(d=>d.nameMatchType)).toEqual(['exact','contextual_exact']);
  expect(q.raw).toBeNull();expect(q.metadata.unresolvedReason).toBe('ambiguous_identity');
 });
 test('co-located duplicates far from the park, or with no park location, stay ambiguous',async()=>{
  const pair=[g(basin,'x',['tourist_attraction'],43.0,-108.0),g(basin,'y',['tourist_attraction'],43.0008,-108.0)];
  expect((await run(pair)).metadata.unresolvedReason).toBe('ambiguous_identity');
  const {latitude,longitude,...unlocated}=yell;
  const close=[g(basin,'x',['tourist_attraction'],44.4187,-110.5745),g(basin,'y',['tourist_attraction'],44.42005,-110.5745)];
  expect((await run(close,{anchor:unlocated})).metadata.unresolvedReason).toBe('ambiguous_identity');
 });
 test('the official trailhead never stands in for the basin by name',async()=>{
  const none=await run([],{official:[trailhead]});
  expect(none.raw).toBeNull();expect(none.lookup).toHaveBeenCalled();
  const close=[g(basin,'x',['tourist_attraction'],44.4187,-110.5745),g(basin,'y',['point_of_interest'],44.42005,-110.5745),
   g('West Thumb Geyser Basin Trailhead','th',['point_of_interest'],44.4167,-110.5735)];
  const r=await run(close,{official:[trailhead]});
  expect(r.raw).toMatchObject({canonicalId:'google:place:x',name:basin});
  expect(r.metadata.candidateDiagnostics.find(d=>d.placeId==='th').rejectionReason).toBe('name_mismatch');
 });
 test('an official record of the basin itself still wins before Google',async()=>{
  const own={...trailhead,name:basin,place_id:'nps:place:west-thumb'};
  const r=await run([g(basin,'x',['tourist_attraction'],44.4187,-110.5745),g(basin,'y',['tourist_attraction'],44.42005,-110.5745)],{official:[own,trailhead]});
  expect(r.raw).toMatchObject({canonicalId:'nps:place:west-thumb',source:'nps'});expect(r.lookup).not.toHaveBeenCalled();
 });
});
