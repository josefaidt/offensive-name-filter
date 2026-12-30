import { defineConfig } from "vitest/config"

// each example has its own dependencies and runs its own tests
export default defineConfig({ test: { dir: "src" } })
