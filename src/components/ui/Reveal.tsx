"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Aparece suavemente al entrar en pantalla. Sin JavaScript o con
 * reduced-motion, el contenido se ve desde el inicio (lo controla el CSS).
 */
export default function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setVisible(true);
        observer.disconnect();
      },
      { rootMargin: "0px 0px -10% 0px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="store-reveal" data-visible={visible} ref={ref}>
      {children}
    </div>
  );
}
