"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function HomeMotion({ children, className }: { children: ReactNode; className: string }) {
  const home = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!home.current || typeof IntersectionObserver === "undefined") return;
    const rim = home.current.querySelector("[data-home-rim]");
    let rimInView = true;
    const syncRim = () => rim?.toggleAttribute("data-home-rim-paused", !rimInView || document.hidden);

    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target === rim) {
          rimInView = isIntersecting;
          syncRim();
          continue;
        }
        if (!isIntersecting) continue;
        target.setAttribute("data-home-revealed", "");
        observer.unobserve(target);
      }
    });

    if (rim) {
      observer.observe(rim);
      document.addEventListener("visibilitychange", syncRim);
      syncRim();
    }

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Las tarjetas de una fila comparten el borde superior de la cuadrícula.
      const elements = home.current.querySelectorAll(
        "[data-home-divider], [data-home-featured] [data-testid='product-card']",
      );
      for (const element of elements) {
        if (!element.hasAttribute("data-home-revealed")) observer.observe(element);
      }
    }
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncRim);
    };
  }, []);

  return (
    <div ref={home} className={className}>
      {children}
    </div>
  );
}
