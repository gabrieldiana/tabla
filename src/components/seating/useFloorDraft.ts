import { useCallback, useEffect, useRef, useState } from "react";
import type { Floor } from "@/lib/domain/types";

export type FloorChange = (f: (fl: Floor) => Floor, opts?: { record?: boolean }) => void;

const LIMIT = 60;

/** Editable copy of the floor with undo/redo. Drags call checkpoint() once, then change(..., { record: false }). */
export function useFloorDraft(saved: Floor) {
  const [floor, setFloor] = useState<Floor>(saved);
  const [dirty, setDirty] = useState(false);
  const [past, setPast] = useState<Floor[]>([]);
  const [future, setFuture] = useState<Floor[]>([]);
  const ref = useRef(floor);
  ref.current = floor;

  useEffect(() => {
    if (!dirty) setFloor(saved);
  }, [saved, dirty]);

  const checkpoint = useCallback(() => {
    setPast((p) => [...p.slice(-LIMIT + 1), ref.current]);
    setFuture([]);
  }, []);

  const change: FloorChange = useCallback((f, opts) => {
    if (opts?.record !== false) checkpoint();
    setFloor((fl) => f(fl));
    setDirty(true);
  }, [checkpoint]);

  const undo = useCallback(() => {
    setPast((p) => {
      const prev = p[p.length - 1];
      if (!prev) return p;
      setFuture((fu) => [ref.current, ...fu].slice(0, LIMIT));
      setFloor(prev);
      setDirty(true);
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((fu) => {
      const next = fu[0];
      if (!next) return fu;
      setPast((p) => [...p, ref.current].slice(-LIMIT));
      setFloor(next);
      setDirty(true);
      return fu.slice(1);
    });
  }, []);

  const markSaved = useCallback(() => {
    setDirty(false);
    setPast([]);
    setFuture([]);
  }, []);

  return { floor, dirty, change, checkpoint, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0, markSaved };
}
