'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';

function BlogSubscribeToastInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const subscribed = searchParams.get('subscribed');
    const unsubscribed = searchParams.get('unsubscribed');
    const subscribeError = searchParams.get('subscribe_error');

    if (subscribed === 'true') {
      setToast({ type: 'success', message: "You're in. Where Next? will send one destination worth considering each week." });
    } else if (unsubscribed === 'true') {
      setToast({ type: 'success', message: "You've been unsubscribed from Where Next?." });
    } else if (subscribeError) {
      setToast({ type: 'error', message: subscribeError === 'expired'
        ? 'That confirmation link has expired. Submit your email again to get a new one.'
        : 'Subscription link is invalid or expired.' });
    }

    if (subscribed || unsubscribed || subscribeError) {
      const remaining = new URLSearchParams(searchParams.toString());
      ['subscribed', 'unsubscribed', 'subscribe_error'].forEach(key => remaining.delete(key));
      const query = remaining.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  }, [searchParams, router, pathname]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role={toast.type === 'success' ? 'status' : 'alert'}
      className="fixed bottom-6 left-1/2 z-50 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-[22px] py-2 pr-2 pl-5 text-[0.9375rem] font-medium"
      style={{ backgroundColor: 'var(--pill)', color: 'var(--pill-text)' }}
    >
      <span>{toast.message}</span>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Close"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg opacity-80 hover:opacity-100"
      >
        &times;
      </button>
    </div>
  );
}

export default function BlogSubscribeToast() {
  return (
    <Suspense fallback={null}>
      <BlogSubscribeToastInner />
    </Suspense>
  );
}
