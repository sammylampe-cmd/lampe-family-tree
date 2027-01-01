"use client";

import { useEffect, useState } from "react";
import { loadPhotoManifest, type PhotoRecord } from "./photos";

let cache: PhotoRecord[] = [];
const listeners = new Set<() => void>();

export function usePhotoManifest(url: string) {
  const [records, setRecords] = useState<PhotoRecord[]>(cache);
  useEffect(() => {
    const sync = () => setRecords(cache);
    listeners.add(sync);
    void loadPhotoManifest(url).then((next) => {
      cache = next;
      listeners.forEach((listener) => listener());
    });
    return () => {
      listeners.delete(sync);
    };
  }, [url]);
  return records;
}
