// ESLint flat config (ESLint 10 dropped .eslintrc). Formatting rules come from
// @stylistic, where ESLint moved them; the settings are the same as before.
const js = require("@eslint/js");
const globals = require("globals");
const stylistic = require("@stylistic/eslint-plugin");

module.exports = [
  { ignores: ["frontend/", "data/", "static/", "node_modules/"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
    plugins: { "@stylistic": stylistic },
    rules: {
      "curly": ["error", "multi-line", "consistent"],
      "max-nested-callbacks": ["error", { max: 4 }],
      "no-console": "off",
      "no-empty-function": "error",
      "no-inline-comments": "error",
      "no-lonely-if": "error",
      "no-shadow": ["error", { allow: ["err", "resolve", "reject"] }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none", ignoreRestSiblings: true }],
      "no-var": "error",
      "prefer-const": "error",
      "yoda": "error",

      "@stylistic/arrow-spacing": ["warn", { before: true, after: true }],
      "@stylistic/brace-style": ["error", "stroustrup", { allowSingleLine: true }],
      "@stylistic/comma-spacing": "error",
      "@stylistic/comma-style": "error",
      "@stylistic/dot-location": ["error", "property"],
      "@stylistic/keyword-spacing": "error",
      "@stylistic/max-statements-per-line": ["error", { max: 2 }],
      "@stylistic/no-floating-decimal": "error",
      "@stylistic/no-multi-spaces": "error",
      "@stylistic/no-multiple-empty-lines": ["error", { max: 2, maxEOF: 1, maxBOF: 0 }],
      "@stylistic/no-trailing-spaces": "warn",
      "@stylistic/list-style": ["error", { singleLine: { spacing: "always" }, overrides: { "[]": "off", "()": "off", "<>": "off" } }],
      "@stylistic/semi": ["error", "always"],
      "@stylistic/space-before-blocks": "error",
      "@stylistic/space-before-function-paren": ["error", { anonymous: "never", named: "never", asyncArrow: "always" }],
      "@stylistic/space-in-parens": "error",
      "@stylistic/space-infix-ops": "error",
      "@stylistic/space-unary-ops": "error",
      "@stylistic/spaced-comment": "error",
    },
  },
];
