import manifest from "../../public/photos/manifest.json";
import { parseManifest, type PhotoRecord } from "./photos";

// Bundled with the app, so photos never depend on a separate request.
export const PHOTOS: PhotoRecord[] = parseManifest(manifest);
