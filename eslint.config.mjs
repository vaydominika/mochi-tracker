import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/.next/**", "**/generated/**", "**/next-env.d.ts", "test-results/**", "playwright-report/**", "apps/desktop/stage/**", "apps/desktop/release/**"],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{tsx,jsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  { rules: { curly: ["error", "all"] } },
);
