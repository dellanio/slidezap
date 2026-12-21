# Contributing

Open an issue before large changes. Send changes through a pull request: the `checks` job must pass.
Never commit secrets or personal data. Tests use fictional data and the Firebase emulators only.

## Before you push

Run `pnpm verify`. It checks formatting, lint, types, unit and Worker tests, the build, the size budgets
and the browser tests.

## Licenses

This repository is MIT.

- Do not copy, translate, adapt or port code, file structure, protocol or text from AGPL projects, and do
  not add AGPL dependencies.
- New dependencies must be MIT, Apache-2.0, BSD or ISC, pinned to an exact version. Read the license file
  before adding one. The fonts are SIL OFL 1.1 and ship with their license.
- Development-only exception: `axe-core` (MPL-2.0) runs in accessibility tests and is never shipped.
