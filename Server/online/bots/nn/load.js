/**
 * Node-only loader for the card-play model. In a browser, fetch
 * bb-play-model.json yourself and call parseModel() from ./model.js.
 */
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { parseModel } from "./model.js";

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MODEL_PATH = join(here, "bb-play-model.json");

/** Returns the model, or null if the file is missing or doesn't match features.js */
export function loadModel(path = DEFAULT_MODEL_PATH) {
  if (!existsSync(path)) return null;
  return parseModel(JSON.parse(readFileSync(path, "utf8")));
}
