"use client";

import { useMemo, useRef, useState } from "react";

type Props<T> = {
  items: T[];
  rowHeight: number;
  height: number;
  render: (item: T, index: number) => React.ReactNode;
  empty?: React.ReactNode;
  onScroll?: (top: number) => void;
};

export function VirtualList<T>({ items, rowHeight, height, render, empty, onScroll }: Props<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const overscan = 6;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visible = Math.ceil(height / rowHeight) + overscan * 2;
  const end = Math.min(items.length, start + visible);
  const slice = useMemo(() => items.slice(start, end), [items, start, end]);

  if (items.length === 0) return <>{empty}</>;

  return (
    <div
      ref={ref}
      className="virtual-list"
      style={{ height }}
      onScroll={(event) => {
        const top = event.currentTarget.scrollTop;
        setScrollTop(top);
        onScroll?.(top);
      }}
    >
      <div style={{ height: items.length * rowHeight, position: "relative" }}>
        {slice.map((item, offset) => {
          const index = start + offset;
          return (
            <div key={index} className="virtual-row" style={{ top: index * rowHeight, height: rowHeight }}>
              {render(item, index)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
