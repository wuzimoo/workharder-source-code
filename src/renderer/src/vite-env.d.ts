/// <reference types="vite/client" />

declare global {
  interface Window {
    trackerApi: import('../../shared/types').TrackerAPI;
  }
}

export {};
