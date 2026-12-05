"use client";

import { usePathname } from "next/navigation";

/**
 * Non-colliding civic side illustrations placed in flex-col rails between the navbar (top-20)
 * and footer (bottom-24) on xl+ viewports so top/bottom artwork never overlaps vertically
 * and side widths never touch centered page cards or text across any portal.
 * Automatically hidden under /admin where AdminPortalShell manages ultra-wide side gutters.
 */
export function SideIllustrations() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none hidden xl:block"
    >
      {/* Left Rail: EVM (top) & Inked Finger (bottom), strictly separated via flex-col gap-6 */}
      <div className="fixed left-2 2xl:left-6 top-20 bottom-24 w-[clamp(140px,14.5vw,230px)] flex flex-col justify-between items-start gap-6">
        <div className="w-full flex-1 min-h-0 flex items-start justify-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/evm.png"
            alt=""
            className="max-h-full max-w-full w-auto h-auto object-contain -rotate-6 opacity-65 2xl:opacity-80"
          />
        </div>
        <div className="w-full flex-1 min-h-0 flex items-end justify-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/inked-finger.png"
            alt=""
            className="max-h-full max-w-full w-auto h-auto object-contain opacity-65 2xl:opacity-80"
          />
        </div>
      </div>

      {/* Right Rail: Parliament (top) & Ballot Box (bottom), strictly separated via flex-col gap-6 */}
      <div className="fixed right-2 2xl:right-6 top-20 bottom-24 w-[clamp(155px,15.5vw,255px)] flex flex-col justify-between items-end gap-6">
        <div className="w-full flex-1 min-h-0 flex items-start justify-end">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/parliament.png"
            alt=""
            className="max-h-full max-w-full w-auto h-auto object-contain opacity-65 2xl:opacity-80"
          />
        </div>
        <div className="w-full flex-1 min-h-0 flex items-end justify-end">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/ballot-box.png"
            alt=""
            className="max-h-full max-w-full w-auto h-auto object-contain opacity-65 2xl:opacity-80"
          />
        </div>
      </div>
    </div>
  );
}
