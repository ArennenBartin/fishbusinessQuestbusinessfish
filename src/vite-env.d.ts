/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_PACKED_DIALOGUE?: string // Published builds may carry the voice clips packed (tools/pack_dialogue.py).
  readonly VITE_PACKED_MODELS?: string // Published builds carry models only as <name>.glb.json.
  readonly VITE_BUILD?: string // Shown on the title screen, so a stale copy is easy to spot.
}
