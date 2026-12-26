import React, { useState } from 'react';
import Link from 'next/link';
import {
  Accessibility, ArrowRight, Calendar, Camera, Car, Clock, CloudRain, Dog, DollarSign, Droplets,
  Info, Lock, MapPin, Mountain, Phone, Star, Tag, Tent, Trees, UserCheck, Users, Wifi, WifiOff,
} from '@components/icons';
import GettingThereSection from './GettingThereSection';
import {
  Facts, FilterChips, IconNote, ListToggle, ParkItem, ParkPhoto, TabSection, iconFact,
} from './ParkTabParts';
import { htmlToPlainText } from '@/utils/htmlUtils';
import { buildCoordinatesMapsUrl } from '@/utils/directionsUtils';
import { formatParkingFee } from '@/utils/parkingUtils';
import {
  filterActivitiesByContent,
  getDisplayPlaceTags,
  isJunkPlaceTag,
  normalizePlaceTag,
} from '@/utils/parkExploreUtils';
import { getWebcamCta, getWebcamImage, getWebcamStatusDisplay } from '@/utils/webcamUtils';
import {
  buildAmenityTabs,
  filterFacilitiesByTab,
  getFacilityExcerpt,
  getFacilityImage,
} from '@/utils/amenityUtils';

const LIST_LIMIT = 10;
const FACILITY_LIMIT = 12;
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** NPS photo record → the shape the list parts use. */
const npsPhoto = (image, fallbackAlt) =>
  image?.url ? { url: image.url, alt: image.altText || fallbackAlt, credit: image.credit } : null;

/** "Open every day at these hours" when all seven days match, else null. */
const sameHoursDaily = (standardHours) => {
  const values = standardHours ? Object.values(standardHours) : [];
  return values.length > 0 && new Set(values).size === 1 ? values[0] : null;
};

/** Photo card in a grid: picture, then the name and words under it. */
function PhotoTile({ image, title, facts, text, href, linkLabel }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const shownFacts = facts.filter(Boolean);
  const body = (
    <>
      {image && !photoFailed && (
        <div className="mb-4 [&_.tv-pic]:aspect-[4/3]">
          <ParkPhoto
            src={image.url}
            alt={image.alt}
            credit={image.credit}
            sizes="(max-width: 640px) 100vw, 420px"
            onFail={() => setPhotoFailed(true)}
          />
        </div>
      )}
      <h3 className="tv-h3">{title}</h3>
      {shownFacts.length > 0 && <Facts items={shownFacts} />}
      {text && <p className="park-item__text">{text}</p>}
      {href && (
        <span className="tv-more mt-1">
          {linkLabel}
          <ArrowRight className="h-4 w-4" />
        </span>
      )}
    </>
  );
  return href ? (
    <Link href={href} className="group block min-w-0">{body}</Link>
  ) : (
    <div className="min-w-0">{body}</div>
  );
}

export function ParkActivitiesTab({
  state,
  activities,
  parkCode,
  activeFilter,
  onFilter,
  expandedLists,
  onToggleList,
}) {
  let content = null;

  if (state.ready) {
    const all = filterActivitiesByContent(activities, 'all');
    const byCategory = all.reduce((groups, activity) => {
      const category = activity.activities?.[0]?.name || 'Other';
      (groups[category] ||= []).push(activity);
      return groups;
    }, {});
    const filters = [
      { id: 'All', name: 'All', count: all.length },
      ...Object.entries(byCategory)
        .sort(([, a], [, b]) => b.length - a.length)
        .map(([category, items]) => ({ id: category, name: category, count: items.length })),
    ];
    const list = !activeFilter || activeFilter === 'All' ? all : byCategory[activeFilter] || [];
    const listKey = `activities:${activeFilter}`;
    const expanded = expandedLists.has(listKey);

    content = (
      <>
        <FilterChips options={filters} active={activeFilter} onSelect={onFilter} />
        <ListToggle
          total={list.length}
          limit={LIST_LIMIT}
          expanded={expanded}
          onToggle={() => onToggleList(listKey)}
        />
        <div className="tv-grid">
          {(expanded ? list : list.slice(0, LIST_LIMIT)).map((activity, index) => {
            const title = activity?.title || activity?.name || 'Activity';
            return (
              <PhotoTile
                key={activity?.id || `${activeFilter}-${index}`}
                href={activity?.id ? `/parks/${parkCode}/activity/${activity.id}` : null}
                linkLabel="View details"
                image={npsPhoto(activity?.images?.[0], title)}
                title={title}
                facts={[
                  iconFact(Mountain, '--icon-nature', activity?.activities?.[0]?.name),
                  iconFact(Clock, '--icon-travel', activity?.duration),
                  activity?.season?.length > 0 && iconFact(Calendar, '--icon-event', activity.season.join(', ')),
                  activity?.arePetsAllowed != null
                    && iconFact(Dog, '--icon-discovery', activity.arePetsAllowed ? 'Pets allowed' : 'No pets'),
                ]}
                text={htmlToPlainText(activity?.shortDescription || activity?.longDescription || '')?.trim()}
              />
            );
          })}
        </div>
      </>
    );
  }

  return <TabSection title="Things to Do" state={state}>{content}</TabSection>;
}

export function ParkPlacesTab({ state, places, park, activeFilter, onFilter, expandedLists, onToggleList }) {
  let content = null;

  if (state.ready) {
    const byTag = new Map();
    const untagged = [];
    places.forEach((place) => {
      const tags = Array.isArray(place.tags)
        ? place.tags.map(normalizePlaceTag).filter((tag) => tag && !isJunkPlaceTag(tag, park))
        : [];
      if (tags.length === 0) untagged.push(place);
      tags.forEach((tag) => {
        if (!byTag.has(tag)) byTag.set(tag, []);
        byTag.get(tag).push(place);
      });
    });
    const topTags = [...byTag.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .slice(0, 10);
    const filters = [
      { id: 'All', name: 'All', count: places.length },
      ...topTags.map(([tag, items]) => ({ id: tag, name: tag, count: items.length })),
      ...(untagged.length ? [{ id: 'Other', name: 'Other', count: untagged.length }] : []),
    ];
    let list = byTag.get(activeFilter) || [];
    if (!activeFilter || activeFilter === 'All') list = places;
    else if (activeFilter === 'Other') list = untagged;
    const listKey = `places:${activeFilter}`;
    const expanded = expandedLists.has(listKey);

    content = (
      <>
        <FilterChips options={filters} active={activeFilter} onSelect={onFilter} />
        <ListToggle
          total={list.length}
          limit={LIST_LIMIT}
          expanded={expanded}
          onToggle={() => onToggleList(listKey)}
        />
        <div className="tv-grid">
          {(expanded ? list : list.slice(0, LIST_LIMIT)).map((place, index) => (
            <PhotoTile
              key={place.id || `${activeFilter}-${index}`}
              image={npsPhoto(place.images?.[0], place.title)}
              title={place.title}
              facts={getDisplayPlaceTags(place.tags, park)}
              text={htmlToPlainText(place.listingDescription || place.bodyText || '')?.trim()}
            />
          ))}
        </div>
      </>
    );
  }

  return <TabSection title="What to See" state={state}>{content}</TabSection>;
}

/** What a campground has, in words. Values are NPS's own. */
function campgroundAmenities(amenities) {
  if (!amenities) return [];
  const water = amenities.potableWater?.[0];
  const showers = amenities.showers?.[0];
  const startsYes = (value) => Boolean(value) && value.startsWith('Yes');
  return [
    water && iconFact(Droplets, '--icon-water', water === 'No water' ? 'No potable water' : `Water: ${water}`),
    iconFact(Users, '--icon-discovery', amenities.toilets?.[0]),
    showers && showers !== 'None' && iconFact(CloudRain, '--icon-water', `Showers: ${showers}`),
    amenities.cellPhoneReception === 'Yes' && iconFact(Wifi, '--icon-success', 'Cell service'),
    amenities.cellPhoneReception === 'No' && iconFact(WifiOff, '--icon-muted', 'No cell service'),
    amenities.campStore === 'Yes' && iconFact(Tag, '--icon-travel', 'Camp store'),
    amenities.firewoodForSale === 'Yes' && iconFact(Trees, '--icon-nature', 'Firewood for sale'),
    amenities.dumpStation === 'Yes' && iconFact(Car, '--icon-stop-transport', 'Dump station'),
    startsYes(amenities.foodStorageLockers) && iconFact(Lock, '--icon-warning', 'Food lockers'),
    startsYes(amenities.staffOrVolunteerHostOnsite) && iconFact(UserCheck, '--icon-stop-visitor', 'Host on-site'),
  ].filter(Boolean);
}

export function ParkCampingTab({ state, campgrounds }) {
  return (
    <TabSection title="Where to Stay" state={state}>
      <div className="park-rows">
        {state.ready && campgrounds.map((campground, index) => {
          const sites = campground.campsites;
          const siteTypes = [
            ['Tent', sites?.tentOnly],
            ['RV', sites?.rvOnly],
            ['Electric hookups', sites?.electricalHookups],
            ['Group', sites?.group],
            ['Horse', sites?.horse],
            ['Walk/Boat-to', sites?.walkBoatTo],
          ].filter(([, count]) => Number(count) > 0);
          const amenities = campgroundAmenities(campground.amenities);
          const fee = campground.fees?.[0]?.cost;

          return (
            <ParkItem
              key={index}
              image={npsPhoto(campground.images?.[0], campground.name)}
              title={campground.name}
              facts={[
                sites?.totalSites && iconFact(Tent, '--icon-stop-camp', `${sites.totalSites} sites`),
                Number(campground.numberOfSitesFirstComeFirstServe) > 0
                  && `${campground.numberOfSitesFirstComeFirstServe} first-come`,
                fee && iconFact(DollarSign, '--icon-event', `$${fee}/night`),
              ]}
              action={campground.reservationUrl ? { href: campground.reservationUrl, label: 'Reserve' } : null}
            >
              <p className="park-item__text">{htmlToPlainText(campground.description)}</p>
              {siteTypes.length > 0 && (
                <Facts items={siteTypes.map(([label, count]) => `${label}: ${count}`)} />
              )}
              {amenities.length > 0 && <Facts items={amenities} />}
              {campground.operatingHours?.[0]?.description && (
                <IconNote icon={Calendar} color="--icon-event">{campground.operatingHours[0].description}</IconNote>
              )}
              {campground.reservationInfo && (
                <IconNote icon={Info} color="--icon-discovery">{htmlToPlainText(campground.reservationInfo)}</IconNote>
              )}
              {campground.accessibility?.adaInfo && (
                <IconNote icon={Accessibility} color="--icon-stop-visitor">
                  {campground.accessibility.adaInfo}
                </IconNote>
              )}
            </ParkItem>
          );
        })}
      </div>
    </TabSection>
  );
}

export function ParkVisitorCentersTab({ state, visitorCenters }) {
  return (
    <TabSection title="Visitor Centers" state={state}>
      <div className="park-rows">
        {state.ready && visitorCenters.map((center, index) => {
          const description = htmlToPlainText(center.description || '')?.trim();
          const hours = center.operatingHours?.[0];
          const hoursText = hours?.description?.trim();
          const dailyHours = sameHoursDaily(hours?.standardHours);

          return (
            <ParkItem
              key={center.id || index}
              image={npsPhoto(center.images?.[0], center.name)}
              title={center.name}
              facts={[
                iconFact(Phone, '--icon-discovery', center.contacts?.phoneNumbers?.[0]?.phoneNumber),
                iconFact(
                  Clock,
                  '--icon-travel',
                  dailyHours && dailyHours !== 'Closed' ? dailyHours : hoursText || dailyHours
                ),
                center.isPassportStampLocation && iconFact(Star, '--icon-discovery', 'Passport stamp'),
              ]}
              action={center.url ? { href: center.url, label: 'NPS page' } : null}
              links={[{
                href: buildCoordinatesMapsUrl(center.latitude, center.longitude, center.name),
                label: 'Get directions',
                icon: MapPin,
              }]}
            >
              {description && <p className="park-item__text">{description}</p>}
              {hoursText && dailyHours && hoursText !== dailyHours && (
                <IconNote icon={Calendar} color="--icon-event">{hoursText}</IconNote>
              )}
            </ParkItem>
          );
        })}
      </div>
    </TabSection>
  );
}

function tourDuration(tour) {
  const { durationMin: min, durationMax: max } = tour;
  if (min || max) {
    const unit = tour.durationUnit || 'h';
    return min && max && min !== max ? `${min}–${max} ${unit}` : `${min || max} ${unit}`;
  }
  return tour.duration;
}

export function ParkToursTab({ state, tours }) {
  return (
    <TabSection title="Self-Guided Tours" state={state}>
      <div className="park-rows">
        {state.ready && tours.map((tour, index) => {
          const photo = tour.images?.[0];
          return (
            <ParkItem
              key={tour.id || index}
              image={photo?.crops?.[0]?.url
                ? { url: photo.crops[0].url, alt: photo.altText || tour.title, credit: photo.credit }
                : null}
              title={tour.title}
              facts={[tour.type !== 'Standard' && tour.type, iconFact(Clock, '--icon-travel', tourDuration(tour)), ...(tour.activities || []).map((item) => item.name)]}
            >
              <p className="park-item__text">{htmlToPlainText(tour.description)?.substring(0, 400)}</p>
              {tour.stops?.length > 0 && (
                <div className="mt-5">
                  <h4 className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Stops ({tour.stops.length})
                  </h4>
                  <ol className="park-rows park-rows--tight mt-3">
                    {tour.stops.map((stop, stopIndex) => (
                      <li key={stop.id || stopIndex} className="flex gap-3 text-[0.9375rem] leading-normal">
                        <span className="w-6 shrink-0 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                          {stop.ordinal || stopIndex + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          {stop.title && (
                            <p className="font-medium" style={{ color: 'var(--text-primary)' }}>{stop.title}</p>
                          )}
                          <p style={{ color: stop.title ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
                            {htmlToPlainText(stop.significance)?.substring(0, 200)
                              || htmlToPlainText(stop.description)?.substring(0, 200)
                              || stop.assetName
                              || 'Stop details not available'}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </ParkItem>
          );
        })}
      </div>
    </TabSection>
  );
}

export function ParkFacilitiesTab({ state, facilities, activeFilter, onFilter, expandedLists, onToggleList }) {
  let content = null;

  if (state.ready) {
    const { tabs: filters, topNames } = buildAmenityTabs(facilities);
    const list = filterFacilitiesByTab(facilities, activeFilter, topNames);
    const listKey = `facilities:${activeFilter}`;
    const expanded = expandedLists.has(listKey);

    content = (
      <>
        {filters.length > 1 && <FilterChips options={filters} active={activeFilter} onSelect={onFilter} />}
        <ListToggle
          total={list.length}
          limit={FACILITY_LIMIT}
          expanded={expanded}
          onToggle={() => onToggleList(listKey)}
        />
        <div className="park-rows">
          {(expanded ? list : list.slice(0, FACILITY_LIMIT)).map((facility, index) => {
            const text = getFacilityExcerpt(facility);
            return (
              <ParkItem
                key={`${facility.placeId || facility.url || index}-${facility.name}`}
                image={getFacilityImage(facility)}
                title={facility.placeName || 'Location'}
                facts={[
                  facility.name,
                  facility.placeType && facility.placeType !== 'General' && facility.placeType,
                ]}
                action={facility.url ? { href: facility.url, label: 'NPS page' } : null}
                links={[{
                  href: buildCoordinatesMapsUrl(facility.latitude, facility.longitude, facility.placeName),
                  label: 'Get directions',
                  icon: MapPin,
                }]}
              >
                {text && <p className="park-item__text">{text}</p>}
              </ParkItem>
            );
          })}
        </div>
      </>
    );
  }

  return <TabSection title="Amenities" state={state}>{content}</TabSection>;
}

function ParkingHours({ hours }) {
  const daily = sameHoursDaily(hours?.standardHours);
  const text = hours?.description;
  return (
    <>
      {(daily || text) && (
        <IconNote icon={Clock} color="--icon-travel">
          {daily && daily !== 'All Day' ? `Open ${daily} daily` : daily ? 'Open 24 hours' : text}
        </IconNote>
      )}
      {!daily && hours?.standardHours && (
        <dl className="park-item__note grid max-w-md grid-cols-1 gap-x-8 sm:grid-cols-2">
          {WEEKDAYS.filter((day) => hours.standardHours[day]).map((day) => (
            <div key={day} className="flex justify-between gap-4">
              <dt className="capitalize">{day.slice(0, 3)}</dt>
              <dd>{hours.standardHours[day]}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

export function ParkParkingTab({ state, parkingLots, park }) {
  return (
    <TabSection
      title="Parking & Access"
      state={state}
      intro={(
        <>
          <GettingThereSection park={park} showMapLinks className="mb-12" />
          <h3 className="park-sub">Parking lots</h3>
        </>
      )}
    >
      <div className="park-rows">
        {state.ready && parkingLots.map((lot, index) => {
          const access = lot.accessibility;
          const note = String(lot.liveStatus?.description || '').trim();
          return (
            <ParkItem
              key={lot.id || index}
              image={lot.images?.[0]?.url
                ? { url: lot.images[0].url, alt: lot.images[0].altText || lot.name }
                : null}
              title={lot.name}
              facts={[
                access?.totalSpaces > 0 && `${access.totalSpaces} spaces`,
                access?.numberofAdaSpaces > 0 && `${access.numberofAdaSpaces} ADA`,
                access?.numberOfOversizeVehicleSpaces > 0 && `${access.numberOfOversizeVehicleSpaces} oversize`,
                formatParkingFee(lot.fees?.[0]),
              ]}
              links={[
                {
                  href: buildCoordinatesMapsUrl(lot.latitude, lot.longitude, lot.name),
                  label: 'Open in Maps',
                  icon: MapPin,
                },
                { href: lot.webcamUrl, label: 'Live webcam', icon: Camera },
              ]}
            >
              {lot.description && <p className="park-item__text">{htmlToPlainText(lot.description)}</p>}
              {note && <p className="park-item__note">{note}</p>}
              <ParkingHours hours={lot.operatingHours?.[0]} />
            </ParkItem>
          );
        })}
      </div>
    </TabSection>
  );
}

const WEBCAM_TONE_CLASS = { active: 'park-good', inactive: 'park-bad' };

export function ParkWebcamsTab({ state, webcams }) {
  return (
    <TabSection title="Webcams" state={state}>
      <div className="park-rows">
        {state.ready && webcams.map((cam, index) => {
          const status = getWebcamStatusDisplay(cam);
          const cta = getWebcamCta(cam);
          const description = htmlToPlainText(cam.description || '')?.trim();
          const note = status.message || cta?.hint;
          return (
            <ParkItem
              key={cam.id || index}
              image={getWebcamImage(cam)}
              title={cam.title}
              facts={[
                status.label && <span className={WEBCAM_TONE_CLASS[status.tone]}>{status.label}</span>,
                cam.isStreaming && status.isActive && 'Livestream',
              ]}
              action={cta}
              links={[{
                href: buildCoordinatesMapsUrl(cam.latitude, cam.longitude, cam.title),
                label: 'Get directions',
                icon: MapPin,
              }]}
            >
              {description && <p className="park-item__text">{description}</p>}
              {note && <p className="park-item__note">{note}</p>}
              {cam.credit && <p className="park-item__note">{cam.credit}</p>}
            </ParkItem>
          );
        })}
      </div>
    </TabSection>
  );
}
