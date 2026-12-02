"use client";

import { usePathname } from "next/navigation";

/**
 * Pure-white transparent civic illustrations anchored in the left and right side gutters
 * on wide viewports across public, submitter, and reviewer surfaces.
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
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none hidden md:block"
    >
      {/* Left Top: Tilted EVM Ballot Unit */}
      <div className="fixed left-[-28px] xl:left-[-12px] 2xl:left-4 top-20 w-40 lg:w-56 xl:w-72 2xl:w-80 opacity-55 lg:opacity-65 xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/evm.png"
          alt=""
          className="w-full h-auto -rotate-6"
        />
      </div>

      {/* Left Bottom: Inked Voter Index Finger */}
      <div className="fixed left-[-18px] xl:left-0 2xl:left-6 bottom-0 w-36 lg:w-52 xl:w-64 2xl:w-76 opacity-55 lg:opacity-65 xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/inked-finger.png"
          alt=""
          className="w-full h-auto"
        />
      </div>

      {/* Right Top: Indian Parliament Rotunda (Sansad Bhavan) & Flag */}
      <div className="fixed right-[-36px] xl:right-[-16px] 2xl:right-2 top-16 w-44 lg:w-64 xl:w-80 2xl:w-[23rem] opacity-55 lg:opacity-65 xl:opacity-80">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/illustrations/parliament.png"
          alt=""
          className="w-full h-auto"
        />
      </div>

      {/* Right Bottom: Ballot Box ("VOTE") & Hand Casting Vote */}
      <div className="fixed right-[-20px] xl:right-0 2xl:right-6 bottom-2 w-40 lg:w-56 xl:w-72 2xl:w-80 opacity-55 lg:opacity-65 xl:opacity-80">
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
