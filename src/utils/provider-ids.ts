/**
 * GLM credential/provider aliases — ONE list, three consumers: credential
 * lookup (`src/utils/auth.ts` re-exports it), the TUI provider gate
 * (`src/utils/panel-signals.ts`) and the Desktop GUI reader (`src/gui`).
 * Lives in its own import-free module so the GUI bundle can share it
 * without dragging auth's node builtins in.
 */
export const CANDIDATE_PROVIDER_IDS = [
  "zhipuai-coding-plan",
  "zai-coding-plan",
  "zai",
  "z-ai",
  "z.ai",
  "zhipu",
  "zhipuai",
] as const;
