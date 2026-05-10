# Contributing

Thanks for your interest in `pod-go-tools`. This is a small project — issues and PRs are welcome.

## Reporting bugs

Please include:

- What you ran (the exact `pnpm pod-go convert ...` command, or the markdown patch you tried to convert).
- What happened (the CLI output, including any warnings).
- What you expected to happen.
- If the bug is in a generated `.pgp`: how it behaves when imported into POD Go Edit (silent? noisy? visual artifact?).
- Your POD Go firmware version if you know it (Settings → About on the device).

## Submitting changes

1. Fork the repo and create a branch.
2. Make your change. Keep it scoped — one fix or feature per PR.
3. Run `pnpm typecheck && pnpm test` before pushing. CI will run the same checks.
4. Open a PR with a short description of what changed and why.

## Working on the registry

The block registry (`src/registry/blocks.ts`) is generated from `src/registry/seed.json` by `scripts/generate-blocks.ts`. If you need to add or fix a block:

1. Hand-tune `MODEL_OVERRIDES` in `scripts/generate-blocks.ts` for aliases, enum mappings, or per-param scaling overrides.
2. Run `pnpm tsx scripts/generate-blocks.ts` to regenerate `src/registry/blocks.generated.ts`.
3. Review the diff; if it looks right, copy it over `src/registry/blocks.ts`.
4. Commit both the script change and the regenerated `blocks.ts`.

If a model isn't yet in `seed.json`, export a POD Go preset that uses it from POD Go Edit, drop the `.pgp` in `examples/`, and run:

```sh
pnpm pod-go extract examples --update-registry
```

That refreshes `seed.json` with the model's parameter shape.

## Scope

`pod-go-tools` is intentionally narrow:

- Markdown → `.pgp` for the POD Go (firmware ~2.50, schema `L6Preset`).
- Round-tripping `.pgp` → registry data via `pod-go extract`.

It is not:

- A general POD Go editor.
- Compatible with HX Stomp, Helix, or other Line 6 devices (different schemas).
- A web UI or hosted service.

PRs that significantly expand scope are unlikely to be merged. Smaller, surgical contributions (new block models, better param-name aliases, scaler bug fixes, doc improvements) are very welcome.

## License

By contributing, you agree your contributions will be licensed under the MIT License (see [LICENSE](LICENSE)).
