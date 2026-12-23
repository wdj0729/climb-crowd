'use client';

import { useEffect, useState } from 'react';

const NOTICE_MS = 2500;

/** Opens the phone's share sheet, or copies the link where there is none. */
export function ShareButton(props: { title: string; path: string; className: string }) {
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function share() {
    const url = location.origin + props.path;
    if (navigator.share) {
      try {
        await navigator.share({ title: props.title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // closed without sharing
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('링크를 복사했어요');
    } catch {
      setNotice('링크를 복사하지 못했어요');
    }
  }

  return (
    <>
      <button type="button" onClick={share} className={props.className}>
        공유
      </button>
      <span role="status" className="order-last text-xs opacity-70">{notice}</span>
    </>
  );
}
