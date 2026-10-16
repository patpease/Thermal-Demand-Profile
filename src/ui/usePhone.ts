import { useEffect, useState } from 'react';

/** PLAN §9: the phone layout is below 640 px. */
export const PHONE_QUERY = '(max-width: 639.98px)';

/** True under the phone breakpoint. Where matchMedia is missing or says no (jsdom), desktop. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY)?.matches);
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_QUERY);
    if (!mq) return;
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return phone;
}
