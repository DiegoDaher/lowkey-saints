"use client";

import Image from "next/image";
import Link from "next/link";

export default function Logo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      aria-label="Lowkey Saints, inicio"
      className="group inline-flex h-24 w-48 items-center justify-center overflow-hidden"
      href="/"
      onNavigate={onNavigate}
    >
      <Image
        alt="Lowkey Saints"
        className="h-full w-full object-contain"
        height={1280}
        priority
        src="/lowkey%20Saints%20sin%20fondo.png"
        width={1280}
      />
    </Link>
  );
}
