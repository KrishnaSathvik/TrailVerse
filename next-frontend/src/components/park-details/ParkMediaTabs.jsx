import React from 'react';
import Image from 'next/image';
import { Clock, Download, ExternalLink, FileText } from '@components/icons';
import { Facts, TabSection, iconFact } from './ParkTabParts';

/** Yellowstone's video texts are camera notes: "Location: Norris Copyright Info: … Frame: 1920 x 1080 … Audio: 48000 Hz". Keep the place. */
export function videoText(description = '') {
  const camera = description.search(/\s*(?:Copyright Info:|Frame:\s*\d)/i);
  return (camera < 0 ? description : description.slice(0, camera)).replace(/^Location:\s*/i, '').trim();
}

export function ParkPhotosTab({ state, photos, parkName, loadingMore, onOpen }) {
  return (
    <TabSection title="Photo Gallery" count={photos.length} state={state}>
      <div className="park-gallery">
        {photos.map((image, index) => (
          <button key={index} type="button" onClick={() => onOpen(index)} className="tv-pic">
            <Image
              src={image.url}
              alt={image.altText || parkName}
              fill
              sizes="(max-width: 760px) 50vw, 280px"
              onError={(event) => { event.target.parentElement.style.display = 'none'; }}
            />
          </button>
        ))}
      </div>
      {loadingMore && <p className="park-small mt-4">Loading more photos…</p>}
    </TabSection>
  );
}

export function ParkVideosTab({ state, videos }) {
  return (
    <TabSection title="Videos" count={state.ready ? videos.length : 0} state={state}>
      <div className="tv-grid">
        {state.ready && videos.map((video, index) => {
          const text = videoText(video.description);
          const minutes = video.durationMs ? Math.round(video.durationMs / 60000) : 0;
          // Pick the best quality video URL from versions array
          const videoUrl = video.versions
            ?.slice()
            .sort((a, b) => (b.heightPixels || 0) - (a.heightPixels || 0))[0]?.url;
          const captionUrl = video.captionFiles?.find((file) => file.language === 'english')?.url;
          const facts = [minutes > 0 && iconFact(Clock, '--icon-travel', `${minutes} min`), video.credit && `Credit: ${video.credit}`].filter(Boolean);

          return (
            <div key={video.id || index} className="min-w-0">
              {videoUrl && (
                <div className="tv-pic mb-4">
                  <video
                    controls
                    preload="metadata"
                    className="aspect-video w-full"
                    poster={video.splashImage?.url || undefined}
                  >
                    <source src={videoUrl} type="video/mp4" />
                    {captionUrl && <track kind="captions" src={captionUrl} srcLang="en" label="English" />}
                  </video>
                </div>
              )}
              <h3 className="tv-h3">{video.title}</h3>
              {facts.length > 0 && <Facts items={facts} />}
              {text && <p className="park-item__text">{text}</p>}
            </div>
          );
        })}
      </div>
    </TabSection>
  );
}

export function ParkBrochuresTab({ state, brochures }) {
  return (
    <TabSection title="Brochures & Maps" state={state}>
      <div className="park-rows park-rows--tight">
        {state.ready && brochures.map((brochure, index) => (
          <div key={index} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
              <FileText className="h-5 w-5" style={{ color: 'var(--icon-discovery)' }} aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium leading-snug break-words" style={{ color: 'var(--text-primary)' }}>
                  {brochure.title || 'Park brochure'}
                </p>
                <p className="park-small">PDF</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={brochure.url} target="_blank" rel="noopener noreferrer" className="tv-btn tv-btn--sm">
                View
                <ExternalLink className="h-4 w-4" />
              </a>
              <a href={brochure.url} download className="tv-btn tv-btn--sm">
                Download
                <Download className="h-4 w-4" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </TabSection>
  );
}
