"use client";

import { useState } from "react";
import { AdminSidebar } from "./AdminSidebar";
import { AdminHeader } from "./AdminHeader";

export function AdminPortalShell({ user, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen w-full bg-[#747D62] text-[#F1F0E8] flex">
      <AdminSidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col relative overflow-x-hidden">
        {/* Ultra-wide non-colliding civic gutter rails (only shown when margins exist outside sidebar + 1440px container) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-y-0 left-0 lg:left-64 right-0 z-0 overflow-hidden select-none hidden min-[1880px]:block"
        >
          <div className="absolute left-3 top-20 bottom-8 w-28 flex flex-col justify-between items-start gap-6">
            <div className="w-full flex-1 min-h-0 flex items-start">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/illustrations/evm.png"
                alt=""
                className="max-h-full max-w-full w-auto h-auto object-contain -rotate-6 opacity-55"
              />
            </div>
            <div className="w-full flex-1 min-h-0 flex items-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/illustrations/inked-finger.png"
                alt=""
                className="max-h-full max-w-full w-auto h-auto object-contain opacity-55"
              />
            </div>
          </div>

          <div className="absolute right-3 top-20 bottom-8 w-32 flex flex-col justify-between items-end gap-6">
            <div className="w-full flex-1 min-h-0 flex items-start justify-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/illustrations/parliament.png"
                alt=""
                className="max-h-full max-w-full w-auto h-auto object-contain opacity-55"
              />
            </div>
            <div className="w-full flex-1 min-h-0 flex items-end justify-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/illustrations/ballot-box.png"
                alt=""
                className="max-h-full max-w-full w-auto h-auto object-contain opacity-55"
              />
            </div>
          </div>
        </div>

        <AdminHeader user={user} onOpenMobileNav={() => setMobileOpen(true)} />
        <div className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
