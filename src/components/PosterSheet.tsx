"use client";

import { useState } from "react";
import { downloadPoster, type PosterChart, type PosterSize } from "@/lib/poster";
import type { FamilyData } from "@/lib/types";

export function PosterSheet({ data, onClose }: { data: FamilyData; onClose: () => void }) {
  const [chart, setChart] = useState<PosterChart>("direct");
  const [size, setSize] = useState<PosterSize>("letter");

  return (
    <>
      <button className="sheet-backdrop" aria-label="Close" onClick={onClose} type="button" />
      <section className="sheet detent-medium" role="dialog" aria-modal="true" aria-labelledby="poster-title">
        <div className="grabber" />
        <h2 id="poster-title">Export poster</h2>
        <p className="story">A print-ready chart with names. Living people are listed without birth years.</p>
        <div className="segmented" role="tablist" aria-label="Chart">
          <button type="button" className={chart === "direct" ? "active" : ""} onClick={() => setChart("direct")}>
            Direct line
          </button>
          <button type="button" className={chart === "descendants" ? "active" : ""} onClick={() => setChart("descendants")}>
            Full descendants
          </button>
        </div>
        <div className="segmented" role="tablist" aria-label="Paper size" style={{ marginTop: 10 }}>
          <button type="button" className={size === "letter" ? "active" : ""} onClick={() => setSize("letter")}>
            Letter
          </button>
          <button type="button" className={size === "poster" ? "active" : ""} onClick={() => setSize("poster")}>
            24×36
          </button>
        </div>
        <button className="primary-btn poster-go" type="button" onClick={() => downloadPoster(data, chart, size)}>
          Download PDF
        </button>
      </section>
    </>
  );
}
