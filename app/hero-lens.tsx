"use client";

import { useEffect, useId, useRef } from "react";

const magnification = 1.19;
const distortion = 24;
const lag = 95;
const interactive = "a[href], button, input, select, textarea, label, summary";

function displacementMap() {
  const canvas = document.createElement("canvas");
  const size = 128;
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;

  const image = context.createImageData(size, size);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = 2 * (column + 0.5) / size - 1;
      const y = 2 * (row + 0.5) / size - 1;
      const distance = Math.hypot(x, y);
      const strength = distance < 1 ? 0.48 * distance ** 2 : 0;
      const index = (row * size + column) * 4;
      image.data[index] = 128 + 255 * x * strength;
      image.data[index + 1] = 128 + 255 * y * strength;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function HeroLens() {
  const filterId = useId();
  const overlay = useRef<HTMLDivElement>(null);
  const optics = useRef<HTMLDivElement>(null);
  const map = useRef<SVGFEImageElement>(null);

  useEffect(() => {
    const lens = overlay.current;
    const view = optics.current;
    const mapImage = map.current;
    const hero = lens?.parentElement;
    if (!hero || !lens || !view || !mapImage) return;

    const enabled = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let sample: HTMLElement | undefined;
    let attempted = false;
    let active = false;
    let animation = 0;
    let lastTime = 0;
    let radius = 0;
    let sampleCenter = 0;
    let x = 0;
    let y = 0;
    let targetX = 0;
    let targetY = 0;

    function draw(time: number) {
      animation = 0;
      const elapsed = lastTime ? time - lastTime : 1000 / 60;
      const blend = 1 - Math.exp(-3 * elapsed / lag);
      x += (targetX - x) * blend;
      y += (targetY - y) * blend;
      const moving = Math.hypot(targetX - x, targetY - y) > 0.1;
      lastTime = moving ? time : 0;
      if (!moving) {
        x = targetX;
        y = targetY;
      }

      lens!.style.transform = `translate3d(${x - radius}px, ${y - radius}px, 0)`;
      if (sample) {
        sample.style.transform = `translate3d(${sampleCenter - x * magnification}px, ${sampleCenter - y * magnification}px, 0) scale(${magnification})`;
      }
      if (moving) animation = requestAnimationFrame(draw);
    }

    function hide() {
      active = false;
      cancelAnimationFrame(animation);
      animation = 0;
      lastTime = 0;
      lens!.classList.remove("is-visible");
      sample?.remove();
      sample = undefined;
    }

    function move(event: PointerEvent) {
      if (!enabled.matches || event.pointerType !== "mouse") return;
      if (event.target instanceof Element && event.target.closest(interactive)) {
        if (active) hide();
        return;
      }

      const bounds = hero!.getBoundingClientRect();
      targetX = event.clientX - bounds.left;
      targetY = event.clientY - bounds.top;

      if (!active) {
        active = true;
        radius = lens!.offsetWidth / 2;
        sampleCenter = view!.offsetWidth / 2;
        x = targetX;
        y = targetY;

        if (!attempted) {
          attempted = true;
          if (window.SVGFEDisplacementMapElement && CSS.supports("filter", "url(#refraction)")) {
            try {
              const source = displacementMap();
              if (source) mapImage!.setAttribute("href", source);
            } catch {
              // The highlight still works without the displacement map.
            }
          }
        }

        if (mapImage!.hasAttribute("href")) {
          sample = hero!.cloneNode(true) as HTMLElement;
          sample.querySelector(".hero-lens")?.remove();
          sample.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
          const heading = sample.querySelector("h1");
          if (heading) {
            const title = document.createElement("div");
            title.className = heading.className;
            title.replaceChildren(...heading.childNodes);
            heading.replaceWith(title);
          }
          sample.removeAttribute("aria-labelledby");
          sample.classList.add("hero-lens-sample");
          sample.inert = true;
          sample.style.width = `${bounds.width}px`;
          const values = hero!.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select");
          sample.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select").forEach((field, index) => {
            field.value = values[index].value;
          });
          view!.append(sample);
          view!.style.filter = `url("#${filterId}")`;
        }
        lens!.classList.add("is-visible");
      }

      if (!animation) animation = requestAnimationFrame(draw);
    }

    hero.addEventListener("pointermove", move, { passive: true });
    hero.addEventListener("pointerleave", hide);
    hero.addEventListener("input", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("resize", hide);
    enabled.addEventListener("change", hide);

    return () => {
      hide();
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", hide);
      hero.removeEventListener("input", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", hide);
      window.removeEventListener("resize", hide);
      enabled.removeEventListener("change", hide);
    };
  }, [filterId]);

  return (
    <div className="hero-lens" ref={overlay} aria-hidden="true">
      <svg className="hero-lens-definitions" width="0" height="0">
        <defs>
          <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage ref={map} result="map" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={distortion} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <div className="hero-lens-optics" ref={optics} />
    </div>
  );
}
