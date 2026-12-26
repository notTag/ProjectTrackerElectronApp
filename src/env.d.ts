/// <reference types="vite/client" />

import type { Project999Bridge } from './shared/bridgeApi'

declare global {
  interface Window {
    project999?: Project999Bridge
  }
}
