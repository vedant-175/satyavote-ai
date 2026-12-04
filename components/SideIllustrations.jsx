"use client";

import { usePathname } from "next/navigation";

/**
 * Full-scale pure-white transparent civic illustrations anchored in the outer side gutters
 * below the navbar (top-20) and above the footer (bottom-24) on xl+ viewports.
 * Automatically hidden under /admin where the dedicated admin sidebar shell renders.
 */
export function SideIllustrations() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none hidden lg:block"
    >
      {/* Left Top: Tilted EVM Ballot Unit (original scale) */}
      <div className="fixed left-[-68px] xl:left-[-44px] 2xl:left-[-16px] top-20 w-44 xl:w-72 2xl:w-80 opacity-50 xl:opacity-70 2xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/evm.png"
          alt=""
          className="w-full h-auto -rotate-6"
        />
      </div>

      {/* Left Bottom: Inked Voter Index Finger (original scale, above footer) */}
      <div className="fixed left-[-56px] xl:left-[-32px] 2xl:left-0 bottom-24 w-40 xl:w-64 2xl:w-76 opacity-50 xl:opacity-70 2xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/inked-finger.png"
          alt=""
          className="w-full h-auto"
        />
      </div>

      {/* Right Top: Indian Parliament Rotunda & Flag (original scale) */}
      <div className="fixed right-[-76px] xl:right-[-48px] 2xl:right-[-20px] top-16 w-48 xl:w-80 2xl:w-[23rem] opacity-50 xl:opacity-70 2xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/parliament.png"
          alt=""
          className="w-full h-auto"
        />
      </div>

      {/* Right Bottom: Ballot Box ("VOTE") & Hand Casting Vote (original scale, above footer) */}
      <div className="fixed right-[-64px] xl:right-[-36px] 2xl:right-[-8px] bottom-24 w-44 xl:w-72 2xl:w-80 opacity-50 xl:opacity-70 2xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/ballot-box.png"
          alt=""
          className="w-full h-auto"
        />
      </div>
    </div>
  );
}
