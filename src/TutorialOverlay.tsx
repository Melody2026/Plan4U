import { useLayoutEffect, useRef, useState } from "react";

import { tourSteps } from "./tutorialSteps";

type Box = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Placement = {
  holes: (Box & { round: boolean })[];
  left: number;
  top: number;
  maxHeight: number;
  arrow: { from: Point; to: Point };
};

export type TutorialScreen = "welcome" | "complete" | number;

const margin = 12;
const gap = 38;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const midpoint = (box: Box) => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
});
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

function visibleBounds(element: HTMLElement, width: number, height: number) {
  const bounds = element.getBoundingClientRect();
  const box = {
    left: Math.max(0, bounds.left - 3),
    top: Math.max(0, bounds.top - 3),
    right: Math.min(width, bounds.right + 3),
    bottom: Math.min(height, bounds.bottom + 3),
  };
  for (
    let parent = element.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    const rect = parent.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(overflowX)) {
      box.left = Math.max(box.left, rect.left + parent.clientLeft);
      box.right = Math.min(box.right, rect.left + parent.clientLeft + parent.clientWidth);
    }
    if (/auto|scroll|hidden|clip/.test(overflowY)) {
      box.top = Math.max(box.top, rect.top + parent.clientTop);
      box.bottom = Math.min(box.bottom, rect.top + parent.clientTop + parent.clientHeight);
    }
  }
  return box.right > box.left && box.bottom > box.top ? box : null;
}

function place(
  holes: Placement["holes"],
  panel: HTMLElement,
  width: number,
  height: number,
  obstacles: Box[],
): Placement {
  const panelWidth = panel.offsetWidth;
  const desiredHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
  const availableHeight = height - 2 * margin;
  const candidates = holes.flatMap((hole, index) => {
    const center = midpoint(hole);
    return (["right", "left", "bottom", "top"] as const).map((side) => {
      const maxHeight = Math.max(
        0,
        Math.min(
          availableHeight,
          side === "bottom"
            ? height - margin - hole.bottom - gap
            : side === "top"
              ? hole.top - margin - gap
              : availableHeight,
        ),
      );
      const panelHeight = Math.min(
        desiredHeight,
        Math.max(Math.min(110, availableHeight), maxHeight),
      );
      const left = clamp(
        side === "right"
          ? hole.right + gap
          : side === "left"
            ? hole.left - gap - panelWidth
            : center.x - panelWidth / 2,
        margin,
        width - margin - panelWidth,
      );
      const top = clamp(
        side === "bottom"
          ? hole.bottom + gap
          : side === "top"
            ? hole.top - gap - panelHeight
            : center.y - panelHeight / 2,
        margin,
        height - margin - panelHeight,
      );
      const box = { left, top, right: left + panelWidth, bottom: top + panelHeight };
      const horizontal = side === "right" || side === "left";
      const from = horizontal
        ? {
            x: side === "right" ? box.left : box.right,
            y: clamp(center.y, box.top + 8, box.bottom - 8),
          }
        : {
            x: clamp(center.x, box.left + 8, box.right - 8),
            y: side === "bottom" ? box.top : box.bottom,
          };
      const to = horizontal
        ? { x: side === "right" ? hole.right + 2 : hole.left - 2, y: center.y }
        : { x: center.x, y: side === "bottom" ? hole.bottom + 2 : hole.top - 2 };
      const distance = horizontal
        ? (from.x - to.x) * (side === "right" ? 1 : -1)
        : (from.y - to.y) * (side === "bottom" ? 1 : -1);
      const score =
        holes.reduce((sum, item) => sum + 6 * overlap(box, item), 0) +
        obstacles.reduce((sum, item) => sum + overlap(box, item) * 0.15, 0) +
        (Math.min(desiredHeight, availableHeight) - panelHeight) * panelWidth * 0.25 +
        (distance < 10 ? 5000 : distance) +
        index;
      return { left, top, maxHeight: panelHeight, arrow: { from, to }, score };
    });
  });
  candidates.sort((a, b) => a.score - b.score);
  return { holes, ...candidates[0] };
}

export function TutorialOverlay({
  screen,
  onStep,
  onDismiss,
}: {
  screen: TutorialScreen;
  onStep: (screen: TutorialScreen) => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const last = tourSteps.length - 1;
  const step = typeof screen === "number" ? tourSteps[screen] : undefined;
  const [measured, setMeasured] = useState<{ screen: TutorialScreen; placement: Placement } | null>(
    null,
  );
  const placement = measured?.screen === screen ? measured.placement : undefined;

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  useLayoutEffect(() => {
    if (!step) return;
    const content = panel.current!;
    let frame = 0;
    let settleUntil = 0;
    let scrolled = false;
    let previous = "";
    const targetSelector =
      step.target === "neighborhood"
        ? '[data-tour="center"], [data-tour="neighbor"]'
        : `[data-tour="${step.target}"]`;
    const obstacleSelector =
      '[data-tour="progress"], [data-tour="toolbar"], [data-tour="legend"], [data-tour="planned"], [data-tour="search-filters"], [data-tour="compare"], .topbar';
    const observer = new ResizeObserver(() => schedule());
    const observed = new Set<Element>();
    const schedule = (until = performance.now()) => {
      settleUntil = Math.max(settleUntil, until);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const measure = () => {
      const width = dialog.current!.clientWidth;
      const height = dialog.current!.clientHeight;
      const targets = [...document.querySelectorAll<HTMLElement>(targetSelector)].filter(
        (element) => {
          const rect = element.getBoundingClientRect();
          return rect.width && rect.height && getComputedStyle(element).visibility === "visible";
        },
      );
      const selected = ["neighborhood", "search-filters"].includes(step.target)
        ? targets
        : step.target === "neighbor"
          ? targets.filter((element) => visibleBounds(element, width, height)).slice(0, 1)
          : targets.slice(0, 1);
      const obstacles = [...document.querySelectorAll<HTMLElement>(obstacleSelector)].filter(
        (element) => getComputedStyle(element).visibility === "visible",
      );
      for (const element of [...selected, ...obstacles]) {
        if (observed.has(element)) continue;
        observed.add(element);
        observer.observe(element);
      }
      if (
        !scrolled &&
        selected.length &&
        !["neighborhood", "neighbor", "center"].includes(step.target)
      ) {
        selected[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        scrolled = true;
      }
      const holes = selected.flatMap((element) => {
        const bounds = visibleBounds(element, width, height);
        return bounds ? [{ ...bounds, round: element.classList.contains("course-node") }] : [];
      });
      if (holes.length) {
        const next = place(
          holes,
          content,
          width,
          height,
          obstacles.map((element) => element.getBoundingClientRect()),
        );
        const key = JSON.stringify(next);
        if (key !== previous) {
          previous = key;
          setMeasured({ screen, placement: next });
        }
      } else if (previous) {
        previous = "";
        setMeasured(null);
      }
      if (!targets.length || performance.now() < settleUntil) schedule();
    };
    const update = () => schedule(performance.now() + 350);
    observer.observe(content);
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("transitionrun", update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("transitionrun", update);
    };
  }, [screen, step]);

  const ready = !step || Boolean(placement);
  useLayoutEffect(() => {
    if (ready) heading.current?.focus({ preventScroll: true });
    else dialog.current?.focus({ preventScroll: true });
  }, [screen, ready]);

  const next = () =>
    onStep(typeof screen === "number" ? (screen === last ? "complete" : screen + 1) : 0);
  const title =
    step?.title ?? (screen === "welcome" ? "Welcome to Plan4U!" : "You're ready to explore!");
  const description =
    step?.description ??
    (screen === "welcome"
      ? "Explore your degree, discover courses, and build your academic plan. Let's take a quick tour to help you get started."
      : "Start discovering courses, building your academic plan, and finding your own path through your degree.");

  return (
    <dialog
      className="tour-dialog"
      ref={dialog}
      aria-labelledby={ready ? "tour-title" : undefined}
      aria-label={ready ? undefined : "Plan4U tutorial"}
      aria-describedby={ready ? "tour-description" : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        if (typeof screen !== "number" || !ready || event.altKey || event.ctrlKey || event.metaKey)
          return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          next();
        } else if (event.key === "ArrowLeft" && screen > 0) {
          event.preventDefault();
          onStep(screen - 1);
        }
      }}
    >
      <svg className="tour-shade" aria-hidden="true">
        <defs>
          <mask id="plan4u-tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {placement?.holes.map((hole, index) => (
              <rect
                key={index}
                x={hole.left}
                y={hole.top}
                width={hole.right - hole.left}
                height={hole.bottom - hole.top}
                rx={hole.round ? "50%" : 7}
                fill="black"
              />
            ))}
          </mask>
          <marker
            id="plan4u-tour-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path d="M0 0 L8 4 L0 8 Z" fill="white" />
          </marker>
        </defs>
        <rect width="100%" height="100%" fill="rgba(4, 8, 17, .76)" mask="url(#plan4u-tour-mask)" />
        {placement?.holes.map((hole, index) => (
          <rect
            key={index}
            x={hole.left}
            y={hole.top}
            width={hole.right - hole.left}
            height={hole.bottom - hole.top}
            rx={hole.round ? "50%" : 7}
            fill="none"
            stroke="white"
          />
        ))}
        {placement && (
          <line
            x1={placement.arrow.from.x}
            y1={placement.arrow.from.y}
            x2={placement.arrow.to.x}
            y2={placement.arrow.to.y}
            stroke="white"
            strokeWidth="1.5"
            markerEnd="url(#plan4u-tour-arrow)"
          />
        )}
      </svg>
      {!ready && (
        <div className="tour-panel tour-panel-centered">
          <p role="status">Locating this tutorial step…</p>
          <div className="tour-actions">
            <button className="tour-skip" onClick={onDismiss}>
              Skip Tutorial
            </button>
          </div>
        </div>
      )}
      <section
        ref={panel}
        className={step ? "tour-panel" : "tour-panel tour-panel-centered"}
        style={{
          left: placement?.left,
          top: placement?.top,
          maxHeight: placement?.maxHeight,
          visibility: ready ? "visible" : "hidden",
        }}
      >
        {typeof screen === "number" && (
          <p className="tour-count">
            {screen + 1} of {tourSteps.length}
          </p>
        )}
        <h2 id="tour-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <p id="tour-description">{description}</p>
        <div className="tour-actions">
          {screen !== "complete" && (
            <button className="tour-skip" onClick={onDismiss}>
              {screen === "welcome" ? "Skip for Now" : "Skip Tutorial"}
            </button>
          )}
          {typeof screen === "number" && screen > 0 && (
            <button onClick={() => onStep(screen - 1)}>Back</button>
          )}
          <button className="tour-primary" onClick={screen === "complete" ? onDismiss : next}>
            {screen === "welcome"
              ? "Start Tutorial"
              : screen === "complete"
                ? "Start Exploring"
                : screen === last
                  ? "Finish"
                  : "Next"}
          </button>
        </div>
      </section>
    </dialog>
  );
}
