/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_QA_BUILD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
