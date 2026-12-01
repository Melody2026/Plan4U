import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { COURSES, COURSE_LIST } from "./data/courses";
import type { PrerequisiteStatus } from "./prerequisiteEvaluation.js";

export type ComparisonSlots = [string, string];

export const prerequisiteLabel = (state: PrerequisiteStatus["state"]) =>
  state === "satisfied"
    ? "Prerequisites satisfied"
    : state === "with-plan"
      ? "Satisfied with planned courses"
      : "Prerequisites incomplete";

export function CompareAction({
  code,
  selected,
  onToggle,
}: {
  code: string;
  selected: boolean;
  onToggle: (code: string) => void;
}) {
  return (
    <button
      className="course-action"
      type="button"
      aria-pressed={selected}
      aria-label={`${selected ? "Remove from comparison" : "Compare"} ${code}`}
      onClick={() => onToggle(code)}
    >
      {selected ? "Selected" : "Compare"}
    </button>
  );
}

export function ComparisonSelector({
  index,
  value,
  other,
  onSelect,
  visible,
}: {
  index: number;
  value: string;
  other: string;
  onSelect: (code: string) => void;
  visible: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);
  const [position, setPosition] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  }>();
  const open = editing && visible;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = COURSE_LIST.filter(
    (course) =>
      course.code !== other &&
      terms.every((term) => `${course.code} ${course.title}`.toLowerCase().includes(term)),
  );

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = input.current!.getBoundingClientRect();
      const viewport = document.documentElement;
      const below = viewport.clientHeight - rect.bottom - 10;
      const above = rect.top - 10;
      const wanted = Math.min(260, Math.max(42, results.length * 42 + 8));
      const opensBelow = below >= wanted || below >= above;
      setPosition({
        left: rect.left,
        width: Math.min(rect.width, viewport.clientWidth - rect.left - 8),
        ...(opensBelow
          ? { top: rect.bottom + 4 }
          : { bottom: viewport.clientHeight - rect.top + 4 }),
        maxHeight: Math.max(0, Math.min(260, opensBelow ? below : above)),
      });
    };
    place();
    const observer = new ResizeObserver(place);
    if (input.current) observer.observe(input.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, results.length]);

  useEffect(() => {
    if (open && active >= 0) {
      const list = options.current;
      const option = document.getElementById(`${id}-option-${active}`);
      if (!list || !option) return;
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [active, id, open]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        event.target !== input.current &&
        !options.current?.contains(event.target)
      ) {
        setEditing(false);
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [open]);

  const choose = (code: string) => {
    onSelect(code);
    setQuery(code);
    setActive(-1);
    setEditing(false);
  };

  return (
    <div className="sc-choice">
      <label htmlFor={id}>Course {index + 1}</label>
      <div className="comparison-input">
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined}
          aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
          placeholder="Search course code or title"
          value={open ? query : value}
          onFocus={(event) => {
            setQuery(value);
            setActive(-1);
            setEditing(true);
            event.currentTarget.select();
          }}
          onClick={(event) => {
            if (!open) {
              event.currentTarget.focus();
              setQuery(value);
              setEditing(true);
            }
          }}
          onBlur={() => setEditing(false)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setEditing(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              setEditing(false);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) {
                setQuery(value);
                setEditing(true);
              }
              if (results.length)
                setActive(
                  event.key === "ArrowDown"
                    ? Math.min(active + 1, results.length - 1)
                    : active < 0
                      ? results.length - 1
                      : Math.max(active - 1, 0),
                );
            } else if (event.key === "Enter" && open && results[active < 0 ? 0 : active]) {
              event.preventDefault();
              choose(results[active < 0 ? 0 : active].code);
            }
          }}
        />
        {value && (
          <button
            type="button"
            className="course-action"
            aria-label={`Clear course ${index + 1}`}
            onClick={() => choose("")}
          >
            ×
          </button>
        )}
      </div>
      {open &&
        position &&
        createPortal(
          <div
            className="comparison-options"
            ref={options}
            style={position}
            id={`${id}-list`}
            role="listbox"
            aria-label={`Course ${index + 1} results`}
          >
            {results.map((course, i) => (
              <div
                key={course.code}
                role="option"
                id={`${id}-option-${i}`}
                aria-selected={i === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(course.code)}
              >
                <strong>{course.code}</strong> {course.title}
              </div>
            ))}
            {!results.length && <div role="status">No matching courses</div>}
          </div>,
          document.body,
        )}
    </div>
  );
}

export function CourseActionDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      className="taken-dialog course-action-dialog"
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="taken-dialog-heading">
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </dialog>
  );
}

export function PlannedCoursesEditor({
  completed,
  planned,
  eligibility,
  onClose,
  onSave,
}: {
  completed: string[];
  planned: string[];
  eligibility: Record<string, PrerequisiteStatus>;
  onClose: () => void;
  onSave: (codes: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = COURSE_LIST.filter((course) =>
    terms.every((term) => `${course.code} ${course.title}`.toLowerCase().includes(term)),
  );
  return (
    <CourseActionDialog title="Add Courses Planned" onClose={onClose}>
      <input
        className="taken-filter"
        aria-label="Search courses to plan"
        placeholder="Search by course code or title"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="plan-picker-results">
        {results.map((course) => {
          const code = course.code;
          const taken = completed.includes(code);
          const added = planned.includes(code);
          const state = eligibility[code].state;
          return (
            <div className="plan-picker-row" key={code}>
              <label>
                <input
                  type="checkbox"
                  disabled={taken || added}
                  checked={taken || added || draft.includes(code)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setDraft((old) =>
                      checked ? [...old, code] : old.filter((item) => item !== code),
                    );
                  }}
                />
                <span>
                  <strong>{code}</strong> {COURSES[code].title}
                </span>
              </label>
              <p>
                {taken && <span className="status-label status-label--completed">Completed · </span>}
                {added && <span className="status-label status-label--planned">Already planned · </span>}
                <span className={`status-label status-label--${state}`}>{prerequisiteLabel(state)}</span>
              </p>
              {state === "incomplete" && (
                <details className="course-disclosure">
                  <summary>View requirements</summary>
                  <p>
                    {course.prerequisiteText ||
                      "Review the Academic Calendar for prerequisite requirements."}
                  </p>
                </details>
              )}
            </div>
          );
        })}
        {!results.length && <p role="status">No matching courses</p>}
      </div>
      <div className="course-actions dialog-actions">
        <button className="course-action" onClick={onClose}>
          Cancel
        </button>
        <button
          className="course-action primary-action"
          disabled={!draft.length}
          onClick={() => onSave(draft)}
        >
          Add Selected Courses{draft.length > 0 && ` (${draft.length})`}
        </button>
      </div>
    </CourseActionDialog>
  );
}
