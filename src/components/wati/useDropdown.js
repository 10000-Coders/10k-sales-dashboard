"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Open/close state for the WATI dropdowns and popovers: closes on outside click and Escape,
 * and `shown` flips one frame after opening so the panel can fade/scale in.
 * `onOpen` runs each time the panel opens.
 */
export default function useDropdown({ onOpen } = {}) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const rootRef = useRef(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    if (!open) {
      setShown(false);
      return undefined;
    }
    onOpenRef.current?.();
    const frame = requestAnimationFrame(() => setShown(true));
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, shown, rootRef, toggle: () => setOpen((v) => !v), close: () => setOpen(false) };
}
