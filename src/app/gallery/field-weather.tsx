"use client";

import { useEffect, useRef } from "react";

const skies = ["sun", "mist", "rain", "clear"] as const;

export function FieldWeather() {
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = field.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden && !motion.matches) {
        timer = window.setTimeout(change, 20000 + Math.random() * 16000);
      }
    }
    function change() {
      const choices = skies.filter(sky => sky !== layer.dataset.weather && (layer.dataset.weather || sky !== "clear"));
      layer.dataset.weather = choices[Math.floor(Math.random() * choices.length)];
      schedule();
    }
    change();
    document.addEventListener("visibilitychange", schedule);
    motion.addEventListener("change", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      motion.removeEventListener("change", schedule);
    };
  }, []);
  return <div ref={field} className="galley-field-weather" aria-hidden="true">
    <i className="galley-field-sun" /><i className="galley-field-mist" /><i className="galley-field-rain" />
  </div>;
}
