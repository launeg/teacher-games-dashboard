# packages/

Shared code used by more than one app, each in its own folder with a `package.json` named `@tgd/<name>`.
Apps depend on a package by adding `"@tgd/<name>": "*"` to their dependencies; npm workspaces link it locally.

Planned (not created yet): `game-contract` (types and messages between the app and games), `sdk` (typed client for the API).
