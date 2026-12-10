"use client";

import React from "react";
import { QR_MATRICES } from "@/lib/domain/demo-data";

export function QrCodeSvg({ roomId }: { roomId: string }) {
  const matrix = QR_MATRICES[roomId];
  if (!matrix) return null;
  const size = matrix.indexOf("/");
  const path = matrix
    .split("/")
    .flatMap((row, y) =>
      [...row].flatMap((cell, x) => (cell === "1" ? [`M${x} ${y}h1v1h-1z`] : [])),
    )
    .join("");

  return (
    <svg
      className="block w-full max-w-[112px] rounded-[8px] bg-white"
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      aria-label={`BURMALSTU:ROOM:${roomId}`}
      role="img"
      shapeRendering="crispEdges"
    >
      <path fill="#111111" d={path} />
    </svg>
  );
}
