import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { searchTourStart, tourSteps } from "./tutorialSteps";

type Box = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Hole = Box & { round: boolean };
type Placement = {
  holes: Hole[];
  left: number;
  top: number;
  arrow: { from: Point; to: Point };
};
type View = "constellation" | "search";
type Screen = "welcome" | "complete" | number;
type Step = (typeof tourSteps)[number];

const margin = 12;
const gap = 24;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const midpoint = (box: Box) => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
});
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const clips = /^(auto|scroll|hidden|clip|overlay)$/;
const geometryProperty =
  /^(transform|translate|scale|rotate|left|top|right|bottom|inset.*|width|height|margin.*|padding.*)$/;

function getHole(element: HTMLElement, viewport: Box): Hole | null {
  const bounds = element.getBoundingClientRect();
  if (!bounds.width || !bounds.height || getComputedStyle(element).visibility !== "visible") {
    return null;
  }
  const box = {
    left: Math.max(viewport.left, Math.floor(bounds.left - 3)),
    top: Math.max(viewport.top, Math.floor(bounds.top - 3)),
    right: Math.min(viewport.right, Math.ceil(bounds.right + 3)),
    bottom: Math.min(viewport.bottom, Math.ceil(bounds.bottom + 3)),
  };
  for (
    let parent = element.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    if (!clips.test(overflowX) && !clips.test(overflowY)) continue;
    const rect = parent.getBoundingClientRect();
    if (clips.test(overflowX)) {
      box.left = Math.max(box.left, Math.ceil(rect.left + parent.clientLeft));
      box.right = Math.min(
        box.right,
        Math.floor(rect.left + parent.clientLeft + parent.clientWidth),
      );
    }
    if (clips.test(overflowY)) {
      box.top = Math.max(box.top, Math.ceil(rect.top + parent.clientTop));
      box.bottom = Math.min(
        box.bottom,
        Math.floor(rect.top + parent.clientTop + parent.clientHeight),
      );
    }
  }
  if (box.right <= box.left || box.bottom <= box.top) return null;
  return {
    ...box,
    round:
      element.classList.contains("course-node") &&
      box.left <= bounds.left &&
      box.right >= bounds.right &&
      box.top <= bounds.top &&
      box.bottom >= bounds.bottom,
  };
}

function place(
  holes: Hole[],
  panel: { width: number; height: number },
  viewport: Box,
  obstacles: Box[],
  pointToFirst: boolean,
): Placement | null {
  const maxLeft = viewport.right - margin - panel.width;
  const maxTop = viewport.bottom - margin - panel.height;
  if (maxLeft < margin || maxTop < margin) return null;
  const xs = new Set([margin, maxLeft]);
  const ys = new Set([margin, maxTop]);
  for (const box of [...holes, ...obstacles]) {
    const center = midpoint(box);
    for (const x of [box.left - panel.width - gap, box.right + gap, center.x - panel.width / 2]) {
      xs.add(clamp(Math.round(x), margin, maxLeft));
    }
    for (const y of [box.top - panel.height - gap, box.bottom + gap, center.y - panel.height / 2]) {
      ys.add(clamp(Math.round(y), margin, maxTop));
    }
  }
  const candidates = Array.from(xs).flatMap((left) =>
    Array.from(ys).flatMap((top) => {
      const box = { left, top, right: left + panel.width, bottom: top + panel.height };
      if (holes.some((hole) => overlap(box, hole))) return [];
      const obscured = obstacles.reduce((sum, obstacle) => sum + overlap(box, obstacle), 0);
      return (pointToFirst ? holes.slice(0, 1) : holes).flatMap((hole) => {
        const center = midpoint(hole);
        const from = {
          x: clamp(center.x, box.left, box.right),
          y: clamp(center.y, box.top, box.bottom),
        };
        const x = from.x - center.x;
        const y = from.y - center.y;
        const rx = (hole.right - hole.left) / 2;
        const ry = (hole.bottom - hole.top) / 2;
        const scale = hole.round
          ? 1 / Math.hypot(x / rx, y / ry)
          : 1 / Math.max(Math.abs(x / rx), Math.abs(y / ry));
        const to = { x: center.x + x * scale, y: center.y + y * scale };
        const distance = Math.hypot(from.x - to.x, from.y - to.y);
        if (distance < 10) return [];
        return [{ left, top, arrow: { from, to }, score: distance + obscured / 350 }];
      });
    }),
  );
  candidates.sort((a, b) => a.score - b.score);
  return candidates.length ? { holes, ...candidates[0] } : null;
}

function useSpotlight(
  step: Step | undefined,
  panel: RefObject<HTMLElement | null>,
  revealResult: (element: HTMLElement) => void,
) {
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useLayoutEffect(() => {
    if (!step) return;
    const app = document.querySelector<HTMLElement>(".app-shell");
    const content = panel.current;
    if (!app || !content) return;

    const addPlanStep = step.target === "add-plan";
    const courseDetailsStep = step.target === "course-details";
    const selector =
      step.target === "neighborhood"
        ? '[data-tour="center"], [data-tour="neighbor"]'
        : addPlanStep
          ? '[data-tour="add-plan"], [data-tour="search-planned"]'
          : `[data-tour="${step.target}"]`;
    const collectMultiple =
      step.target === "neighborhood" || step.target === "search-filters" || addPlanStep;
    const resultStep = ["result", "course-code", "add-plan"].includes(step.target);
    const obstaclesSelector =
      ".topbar, .map-label, .progress-card, .map-toolbar, .legend, .sidebar-header, .sc-compare, .sc-planned";
    let frame = 0;
    let fallback = 0;
    let sampled: string | undefined;
    let displayed: string | undefined;
    let scrolled = false;
    const observed = new Set<Element>();
    const resize = new ResizeObserver(() => schedule());
    const mutation = new MutationObserver(() => schedule());

    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }

    function clearPlacement() {
      sampled = undefined;
      if (displayed !== undefined) {
        displayed = undefined;
        setPlacement(null);
      }
    }

    function waitForTarget() {
      clearPlacement();
      if (!fallback) {
        fallback = window.setTimeout(() => setUnavailable(true), 250);
      }
    }

    function measure() {
      frame = 0;
      const targets = Array.from(app!.querySelectorAll<HTMLElement>(selector));
      for (const target of targets) {
        for (
          let element: Element | null = target;
          element && !observed.has(element);
          element = element.parentElement
        ) {
          observed.add(element);
          resize.observe(element);
        }
      }
      const moving = [...observed].some((element) =>
        element
          .getAnimations()
          .some(
            (animation) =>
              "transitionProperty" in animation &&
              geometryProperty.test(String(animation.transitionProperty)) &&
              (animation.pending || animation.playState === "running"),
          ),
      );
      if (moving) {
        clearPlacement();
        window.clearTimeout(fallback);
        fallback = 0;
        setUnavailable(false);
        return;
      }

      const primary = targets[0];
      if (courseDetailsStep && primary && !scrolled &&
          getComputedStyle(primary).visibility === "visible") {
        const plan = primary.querySelector(".plan-button");
        const comparison = primary.querySelector(".detail-comparison-actions");
        if (plan && comparison) {
          const viewportTop = primary.getBoundingClientRect().top + primary.clientTop;
          const bottom = comparison.getBoundingClientRect().bottom - viewportTop;
          const top = plan.getBoundingClientRect().top - viewportTop;
          const offset = bottom - primary.clientHeight + 8;
          if (offset > 0) primary.scrollTop += Math.min(offset, Math.max(0, top - 8));
          scrolled = true;
        }
      }
      if (
        resultStep &&
        !scrolled &&
        primary &&
        primary.dataset.tour === step?.target &&
        primary.getClientRects().length
      ) {
        scrolled = true;
        revealResult(primary);
      }

      const viewport = {
        left: 0,
        top: 0,
        right: document.documentElement.clientWidth,
        bottom: document.documentElement.clientHeight,
      };
      const measuredHoles = targets.map((element) => getHole(element, viewport));
      const visible = measuredHoles.filter((hole) => hole !== null);
      const holes = collectMultiple ? visible : visible.slice(0, 1);
      if (
        !holes.length ||
        (addPlanStep && (primary?.dataset.tour !== "add-plan" || !measuredHoles[0]))
      ) {
        waitForTarget();
        return;
      }

      const size = { width: content!.offsetWidth, height: content!.offsetHeight };
      const obstacles = [...app!.querySelectorAll<HTMLElement>(obstaclesSelector)].flatMap(
        (element) => getHole(element, viewport) ?? [],
      );
      const geometry = JSON.stringify([holes, size, viewport, obstacles]);
      if (geometry === displayed) return;
      // Confirm the layout on the next frame before showing a new spotlight.
      if (geometry !== sampled) {
        sampled = geometry;
        schedule();
        return;
      }

      const next = place(holes, size, viewport, obstacles, addPlanStep);
      if (!next) {
        waitForTarget();
        return;
      }
      window.clearTimeout(fallback);
      fallback = 0;
      displayed = geometry;
      setUnavailable(false);
      setPlacement(next);
    }

    const transition = (event: TransitionEvent) => {
      if (
        event.target instanceof Element &&
        observed.has(event.target) &&
        geometryProperty.test(event.propertyName)
      )
        schedule();
    };
    resize.observe(app);
    resize.observe(content);
    mutation.observe(app, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
    window.addEventListener("resize", schedule);
    app.addEventListener("scroll", schedule, true);
    app.addEventListener("transitionrun", transition);
    app.addEventListener("transitionend", transition);
    app.addEventListener("transitioncancel", transition);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
      resize.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", schedule);
      app.removeEventListener("scroll", schedule, true);
      app.removeEventListener("transitionrun", transition);
      app.removeEventListener("transitionend", transition);
      app.removeEventListener("transitioncancel", transition);
    };
  }, [step, panel, revealResult]);

  return { placement, unavailable };
}

function ScreenContent({
  screen,
  onStep,
  onDismiss,
  revealResult,
}: {
  screen: Screen;
  onStep: (screen: Screen) => void;
  onDismiss: () => void;
  revealResult: (element: HTMLElement) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const numbered = typeof screen === "number";
  const step = numbered ? tourSteps[screen] : undefined;
  const keyItems = step?.keyItems;
  const { placement, unavailable } = useSpotlight(step, panel, revealResult);
  const ready = !step || Boolean(placement) || unavailable;
  const last = tourSteps.length - 1;
  const next = () => onStep(numbered ? (screen === last ? "complete" : screen + 1) : 0);
  const title =
    step?.title ?? (screen === "welcome" ? "Welcome to Plan4U!" : "You're ready to explore!");
  const description =
    step?.description ??
    (screen === "welcome"
      ? "Explore your degree, discover courses, and build your academic plan. Let's take a quick tour to help you get started."
      : "Start discovering courses, building your academic plan, and finding your own path through your degree.");

  useLayoutEffect(() => {
    if (ready) heading.current?.focus({ preventScroll: true });
    else panel.current?.closest("dialog")?.focus({ preventScroll: true });
  }, [ready]);

  return (
    <>
      <svg className="tour-shade" aria-hidden="true">
        <defs>
          <mask id="plan4u-tour-mask" maskUnits="userSpaceOnUse">
            <rect width="100%" height="100%" fill="white" />
            {placement?.holes.map((hole, index) => (
              <rect
                key={index}
                className="tour-cutout"
                x={hole.left}
                y={hole.top}
                width={hole.right - hole.left}
                height={hole.bottom - hole.top}
                rx={hole.round ? (hole.right - hole.left) / 2 : 4}
                ry={hole.round ? (hole.bottom - hole.top) / 2 : 4}
                fill="black"
              />
            ))}
          </mask>
          <marker
            id="plan4u-tour-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="8"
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
            rx={hole.round ? (hole.right - hole.left) / 2 : 4}
            ry={hole.round ? (hole.bottom - hole.top) / 2 : 4}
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
      <section
        ref={panel}
        className={`tour-panel ${step ? "tour-panel-step" : ""} ${keyItems ? "tour-panel-key" : ""} ${placement ? "" : "tour-panel-centered"}`}
        aria-hidden={!ready}
        style={{
          left: placement?.left,
          top: placement?.top,
          visibility: ready ? "visible" : "hidden",
        }}
        onKeyDown={(event) => {
          if (!numbered || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === "ArrowRight") {
            event.preventDefault();
            next();
          } else if (event.key === "ArrowLeft" && screen > 0) {
            event.preventDefault();
            onStep(screen - 1);
          }
        }}
      >
        <div className="tour-copy">
          {numbered && (
            <p className="tour-count">
              {screen + 1} of {tourSteps.length}
            </p>
          )}
          <h2 id="tour-title" ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {keyItems && (
            <ul className="tour-key">
              {keyItems.map(([label, detail]) => (
                <li key={label}>
                  <strong>{label}:</strong> {detail}
                </li>
              ))}
            </ul>
          )}
          <p>{description}</p>
          {unavailable && (
            <p className="tour-note">This control can’t be highlighted in the current view.</p>
          )}
        </div>
        <div className="tour-actions">
          {screen !== "complete" && (
            <button className="tour-skip" onClick={onDismiss}>
              {screen === "welcome" ? "Skip for Now" : "Skip Tutorial"}
            </button>
          )}
          {numbered && screen > 0 && <button onClick={() => onStep(screen - 1)}>Back</button>}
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
    </>
  );
}

export function TutorialOverlay({
  view,
  onViewChange,
  onComplete,
  onDismiss,
  onCourseDetailsPreview,
}: {
  view: View;
  onViewChange: (view: View) => void;
  onComplete: () => void;
  onDismiss: () => void;
  onCourseDetailsPreview: (visible: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const startingView = useRef(view);
  const resultsScroll = useRef<{ panel: HTMLElement; top: number } | null>(null);
  const [screen, setScreen] = useState<Screen>("welcome");

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    modal.querySelector("h2")?.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  const revealResult = useCallback((target: HTMLElement) => {
    // Scroll only the results list. Scrolling ancestors can shift the workspace.
    const panel = target.closest<HTMLElement>(".sc-results");
    if (!panel) return;
    const targetBounds = target.getBoundingClientRect();
    const panelBounds = panel.getBoundingClientRect();
    const top = targetBounds.top - panelBounds.top + panel.scrollTop;
    const bottom = top + targetBounds.height;
    if (top >= panel.scrollTop && bottom <= panel.scrollTop + panel.clientHeight) return;
    resultsScroll.current ??= { panel, top: panel.scrollTop };
    panel.scrollTop =
      top < panel.scrollTop || targetBounds.height >= panel.clientHeight
        ? top
        : bottom - panel.clientHeight;
  }, []);

  const restoreResults = () => {
    if (resultsScroll.current) {
      const { panel, top } = resultsScroll.current;
      panel.scrollTop = top;
      resultsScroll.current = null;
    }
  };
  const changeStep = (next: Screen) => {
    const nextView =
      typeof next === "number" && next >= searchTourStart ? "search" : "constellation";
    if (nextView !== view) {
      restoreResults();
      onViewChange(nextView);
    }
    onCourseDetailsPreview(typeof next === "number" && tourSteps[next]?.target === "course-details");
    if (next === "complete") onComplete();
    setScreen(next);
  };
  const dismiss = () => {
    restoreResults();
    onCourseDetailsPreview(false);
    if (screen !== "complete" && view !== startingView.current) onViewChange(startingView.current);
    onDismiss();
  };

  return createPortal(
    <dialog
      ref={dialog}
      className="tour-dialog"
      aria-label="Plan4U tutorial"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <ScreenContent
        key={screen}
        screen={screen}
        onStep={changeStep}
        onDismiss={dismiss}
        revealResult={revealResult}
      />
    </dialog>,
    document.body,
  );
}
