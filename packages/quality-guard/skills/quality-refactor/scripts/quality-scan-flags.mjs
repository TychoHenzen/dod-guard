import { resolve } from "node:path";

export const FLAG_HANDLERS = {
  format: (options, value) => {
    options.format = value;
  },
  rules: (options, value) => {
    options.rules = value.split(",").filter(Boolean);
  },
  exclude: (options, value) => options.excludes.push(value),
  "test-path": (options, value) => options.testPaths.push(value),
  "registered-attribute": (options, value) =>
    options.registeredAttributes.push(value),
  "no-config": (options) => {
    options.noConfig = true;
  },
  root: (options, value) => {
    options.root = resolve(value);
  },
  "settings-root": (options, value) => {
    options.settingsRoot = resolve(value);
  },
  "layers-root": (options, value) => {
    options.layersRoot = resolve(value);
  },
  top: (options, value) => {
    options.top = Number.parseInt(value, 10) || 15;
  },
};
