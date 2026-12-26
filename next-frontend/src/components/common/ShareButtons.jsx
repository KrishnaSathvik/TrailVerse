import React, { useState } from 'react';
import { Facebook, Twitter, Instagram, Link2, Mail, Share2, Download, X } from '@components/icons';
import { useToast } from '../../context/ToastContext';
import { logShare } from '../../utils/analytics';
import Button from './Button';

const ShareButtons = ({
  url,
  title,
  description,
  image,
  type = 'default',
  showPrint = null,
  blogPost = null,
  trip = null,
  heroOverlay = false,
}) => {
  const { showToast } = useToast();
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const shouldShowPdf = showPrint !== null
    ? showPrint
    : Boolean(blogPost || trip);

  const generatePublicUrl = () => {
    if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
      if (url.includes('nationalparksexplorerusa.com')) {
        return url;
      }
    }

    if (typeof window !== 'undefined' && window.location.href) {
      const currentUrl = window.location.href;
      if (currentUrl.includes('nationalparksexplorerusa.com')) {
        return currentUrl;
      }
      if (currentUrl.includes('localhost') || currentUrl.includes('127.0.0.1')) {
        const pathname = window.location.pathname;
        const search = window.location.search;
        const hash = window.location.hash;
        return `https://www.nationalparksexplorerusa.com${pathname}${search}${hash}`;
      }
      return currentUrl;
    }

    return url || '';
  };

  const getAbsoluteImageUrl = (imgUrl) => {
    if (!imgUrl || imgUrl.trim() === '') return null;
    if (imgUrl.startsWith('http://') || imgUrl.startsWith('https://') || imgUrl.startsWith('data:')) {
      return imgUrl;
    }

    const baseUrl = typeof window !== 'undefined'
      ? window.location.origin
      : 'https://www.nationalparksexplorerusa.com';

    if (imgUrl.startsWith('//')) {
      const protocol = typeof window !== 'undefined' ? window.location.protocol : 'https:';
      return `${protocol}${imgUrl}`;
    }

    if (imgUrl.startsWith('/')) {
      return `${baseUrl}${imgUrl}`;
    }

    return `${baseUrl}/${imgUrl}`;
  };

  const shareUrl = generatePublicUrl();
  const shareImageUrl = image ? getAbsoluteImageUrl(image) : null;

  const shortenUrl = (value) => {
    if (!value) return '';
    try {
      const urlObj = new URL(value);
      const hostname = urlObj.hostname.replace(/^www\./, '');
      return hostname + urlObj.pathname;
    } catch {
      const match = value.match(/https?:\/\/(?:www\.)?([^/]+)(.*)/);
      if (match) {
        return match[1] + match[2];
      }
      return value;
    }
  };

  const handleCopyLink = () => {
    const currentUrl = generatePublicUrl();
    navigator.clipboard.writeText(currentUrl);
    logShare('copy_link', title || currentUrl, type);
    showToast('Link copied to clipboard!', 'success');
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        const currentUrl = generatePublicUrl();
        const currentTitle = title || 'Check this out!';
        await navigator.share({ title: currentTitle, url: currentUrl });
        logShare('native_share', title || currentUrl, type);
        showToast('Shared successfully!', 'success');
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Error sharing:', error);
          showToast('Failed to share. Please try again.', 'error');
        }
      }
    } else {
      handleCopyLink();
    }
  };

  const handleSavePdf = async () => {
    if (!blogPost && !trip) {
      showToast('PDF export is not available for this page.', 'info');
      return;
    }

    setIsExportingPdf(true);
    try {
      if (trip) {
        const { exportTripPdf } = await import('@/lib/pdf/exportTripPdf');
        await exportTripPdf({
          title: trip.title || title,
          parkName: trip.parkName || null,
          parkCode: trip.parkCode || null,
          tripId: trip.tripId || trip._id || null,
          shareId: trip.shareId || null,
          formData: trip.formData || {},
          plan: trip.plan || null,
          heroImage: trip.heroImage || image || null,
        });
        logShare('save_pdf', title || trip.title, type);
        showToast('Trip plan exported as PDF!', 'success');
      } else {
        const { exportBlogPdf } = await import('@/lib/pdf/exportBlogPdf');
        await exportBlogPdf({
          ...blogPost,
          canonicalUrl: blogPost.canonicalUrl || shareUrl || url,
        });
        logShare('save_pdf', title || blogPost.title, type);
        showToast('Article saved as PDF!', 'success');
      }
    } catch (error) {
      console.error('PDF export error:', error);
      showToast('Failed to export PDF. Please try again.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const getShareUrl = (platform) => {
    const currentUrl = generatePublicUrl();
    const currentTitle = title || '';
    const shortenedUrl = shortenUrl(currentUrl);
    logShare(platform.toLowerCase(), currentTitle || currentUrl, type);

    switch (platform) {
      case 'Facebook':
        return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(currentUrl)}`;
      case 'Twitter':
        return `https://twitter.com/intent/tweet?url=${encodeURIComponent(currentUrl)}&text=${encodeURIComponent(currentTitle)}`;
      case 'Instagram':
        return 'https://www.instagram.com/';
      case 'LinkedIn':
        return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(currentUrl)}`;
      case 'WhatsApp': {
        const whatsappText = `${currentTitle} ${shortenedUrl}`;
        return `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
      }
      case 'Reddit':
        return `https://reddit.com/submit?url=${encodeURIComponent(currentUrl)}&title=${encodeURIComponent(currentTitle)}`;
      case 'Email': {
        const emailBody = `${currentTitle}\n${shortenedUrl}`;
        return `mailto:?subject=${encodeURIComponent(currentTitle)}&body=${encodeURIComponent(emailBody)}`;
      }
      default:
        return currentUrl;
    }
  };

  const shareLinks = [
    { name: 'Facebook', icon: Facebook, color: 'var(--icon-discovery)' },
    { name: 'Twitter', icon: Twitter, color: 'var(--icon-water)' },
    { name: 'Instagram', icon: Instagram, color: 'var(--icon-event)' },
    { name: 'LinkedIn', icon: Share2, color: 'var(--icon-discovery)' },
    { name: 'WhatsApp', icon: Share2, color: 'var(--icon-success)' },
    { name: 'Reddit', icon: Share2, color: 'var(--icon-event)' },
    { name: 'Email', icon: Mail, color: 'var(--icon-trailie)' },
  ];

  const supportsNativeShare = typeof navigator !== 'undefined' && navigator.share;
  const isCompactShareMenu = type === 'park' || type === 'article' || type === 'itinerary';
  const closeMenu = () => setShowMoreOptions(false);
  const openShareLink = (name) => window.open(getShareUrl(name), '_blank', 'noopener,noreferrer');

  const linkItems = (links) => links.map((link) => ({
    label: link.name,
    icon: link.icon,
    color: link.color,
    onSelect: () => openShareLink(link.name),
  }));

  const renderMenu = (menuLabel, items) => (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      onClick={closeMenu}
    >
      <div
        className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-[28px] p-3"
        style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
        role="dialog"
        aria-modal="true"
        aria-label={menuLabel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-2 flex items-start justify-between gap-4 pl-4 pt-3">
          <div>
            <h3 className="tv-h3">{menuLabel}</h3>
            <p className="text-[0.9375rem]" style={{ color: 'var(--text-tertiary)' }}>
              Choose how to share
            </p>
          </div>
          <button
            type="button"
            onClick={closeMenu}
            className="-mt-2 grid h-11 w-11 flex-shrink-0 place-items-center rounded-full hover:bg-[var(--surface)]"
            style={{ color: 'var(--text-tertiary)' }}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {items.map(({ label, icon: Icon, color, onSelect, disabled }) => (
          <button
            key={label}
            type="button"
            disabled={disabled}
            onClick={async () => {
              await onSelect();
              closeMenu();
            }}
            className="header-menu__item disabled:opacity-60"
          >
            <Icon className="h-5 w-5 flex-shrink-0" style={{ color }} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  const openMenuOrNativeShare = async (tryNative) => {
    if (tryNative && supportsNativeShare) {
      try {
        await handleNativeShare();
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    setShowMoreOptions(!showMoreOptions);
  };

  if (isCompactShareMenu) {
    const isArticleStyle = type === 'article' || type === 'itinerary';
    const buttonLabel =
      type === 'article' ? 'Share Article' : type === 'itinerary' ? 'Share' : 'Share Park';
    const menuLabel =
      type === 'article'
        ? 'Share This Article'
        : type === 'itinerary'
          ? 'Share This Itinerary'
          : 'Share This Park';

    const items = [
      ...(supportsNativeShare || !isArticleStyle
        ? [{ label: 'Share via...', icon: Share2, color: 'var(--icon-nature)', onSelect: handleNativeShare }]
        : []),
      { label: 'Copy link', icon: Link2, color: 'var(--icon-travel)', onSelect: handleCopyLink },
      ...linkItems(shareLinks.filter((link) => ['Facebook', 'Twitter', 'Email'].includes(link.name))),
      ...(shouldShowPdf
        ? [{
            label: isExportingPdf ? 'Exporting...' : 'Save as PDF',
            icon: Download,
            color: 'var(--icon-travel)',
            onSelect: handleSavePdf,
            disabled: isExportingPdf,
          }]
        : []),
    ];

    return (
      <div className={`w-full sm:w-auto sm:flex-shrink-0 ${heroOverlay ? 'shrink-0' : ''}`}>
        <Button
          onClick={() => openMenuOrNativeShare(!isArticleStyle)}
          variant="secondary"
          size="sm"
          icon={Share2}
          iconColor={heroOverlay ? undefined : 'var(--icon-discovery)'}
          className="w-full sm:w-auto sm:flex-shrink-0"
          style={heroOverlay ? { backgroundColor: 'rgba(255, 255, 255, 0.2)', color: '#fff' } : undefined}
          title={menuLabel}
        >
          {buttonLabel}
        </Button>
        {showMoreOptions && renderMenu(menuLabel, items)}
      </div>
    );
  }

  const iconButtonStyle = { width: 44, padding: 0 };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {shareLinks.slice(0, 3).map((link) => (
        <Button
          key={link.name}
          onClick={() => openShareLink(link.name)}
          size="sm"
          icon={link.icon}
          iconColor={link.color}
          title={`Share on ${link.name}`}
          style={iconButtonStyle}
        />
      ))}

      <Button
        onClick={() => openMenuOrNativeShare(true)}
        size="sm"
        icon={Share2}
        iconColor="var(--icon-nature)"
        title={supportsNativeShare ? 'Share to other apps' : 'More sharing options'}
        style={iconButtonStyle}
      />

      <Button onClick={handleCopyLink} size="sm" icon={Link2} iconColor="var(--icon-travel)" title="Copy link" style={iconButtonStyle} />

      {shouldShowPdf && (
        <Button
          onClick={handleSavePdf}
          size="sm"
          icon={Download}
          iconColor="var(--icon-travel)"
          title="Save as PDF"
          disabled={isExportingPdf}
          style={iconButtonStyle}
        />
      )}

      {showMoreOptions && renderMenu('More sharing options', linkItems(shareLinks.slice(3)))}
    </div>
  );
};

export default ShareButtons;
