# Contributing to EvalForge

Thank you for your interest in contributing to **EvalForge**!

## Development Setup

```bash
git clone https://github.com/Ko4ergaaa/evalforge.git
cd evalforge
npm install
```

## Useful Commands

- `npm run typecheck` — Run strict TypeScript type checking
- `npm run build` — Compile `src/` into `dist/`
- `npm test` — Run all Vitest unit and integration tests
- `npm run demo` — Run the 8-case customer support evaluation demo and generate Console, JSON, Markdown, and HTML reports

## Adding a New Assertion Type

1. Add the assertion type name to `AssertionType` in `src/types.ts` and `VALID_ASSERTIONS` in `src/config.ts`.
2. Implement the evaluation logic in `src/evaluators/assertions.ts`.
3. Add unit tests in `tests/assertions.test.ts`.
4. Document the assertion in `README.md`.

## Adding a New Provider

1. Implement `LLMProvider` in `src/providers/<provider>.ts` using native `fetch` (zero runtime dependencies).
2. Register the provider in `createProvider` (`src/providers/base.ts`) and `VALID_PROVIDERS` (`src/config.ts`).
3. Add provider tests and update `README.md`.

## Pull Request Guidelines

- Keep runtime dependencies at zero unless strongly justified.
- Ensure `npm run typecheck`, `npm run build`, and `npm test` all pass before opening a PR.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
