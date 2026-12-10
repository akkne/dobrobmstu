"use client";

import React from "react";

export function BurmalstuLogo({ className = "w-[26px] h-[22px]" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 5.2C4.2 3.2 6.8 3.2 9 5.2C11.2 7.2 13.8 7.2 16 5.2C18.2 3.2 20.5 3.2 22 4.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M2 10.2C4.2 8.2 6.8 8.2 9 10.2C11.2 12.2 13.8 12.2 16 10.2C18.2 8.2 20.5 8.2 22 9.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M2 15.2C4.2 13.2 6.8 13.2 9 15.2C11.2 17.2 13.8 17.2 16 15.2C18.2 13.2 20.5 13.2 22 14.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
