"use client";

import { useState } from "react";
import { AdminSidebar } from "./AdminSidebar";
import { AdminHeader } from "./AdminHeader";

export function AdminPortalShell({ user, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen w-full bg-[#1C211C] text-[#F1F0E8] flex">
      <AdminSidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col relative overflow-x-hidden">
        {/* Matching civic side-gutter illustrations aligned inside the admin workspace */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-y-0 left-0 lg:left-64 right-0 z-0 overflow-hidden select-none hidden md:block"
        >
          <div className="absolute left-[-20px] top-20 w-44 xl:w-56 opacity-15 xl:opacity-20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/evm.png" alt="" className="w-full h-auto -rotate-6" />
          </div>
          <div className="absolute left-[-12px] bottom-0 w-40 xl:w-52 opacity-15 xl:opacity-20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/inked-finger.png" alt="" className="w-full h-auto" />
          </div>
          <div className="absolute right-[-24px] top-16 w-48 xl:w-64 opacity-15 xl:opacity-20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/parliament.png" alt="" className="w-full h-auto" />
          </div>
          <div className="absolute right-[-14px] bottom-2 w-44 xl:w-56 opacity-15 xl:opacity-20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/ballot-box.png" alt="" className="w-full h-auto" />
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
