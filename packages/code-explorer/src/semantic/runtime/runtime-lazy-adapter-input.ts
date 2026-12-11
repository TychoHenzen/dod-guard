import type { LanguageAdapter } from "../adapters/language-adapter.js";
import type { Language, RelationCapabilities } from "../contracts/contract.js";

export type LazyAdapterInput = {
  language: Language;
  backendName: string;
  capabilities: RelationCapabilities;
  isPresent: () => Promise<boolean>;
  build: () => Promise<LanguageAdapter>;
  now?: () => number;
};
