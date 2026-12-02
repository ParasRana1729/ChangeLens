# Shared type edit

**Run 3 of 4 package suites.** The comparison edits `packages/shared/src/types.ts`. The `shared` suite checks the edited package, and the `api` and `ui` suites check packages that declare a dependency on `shared`. The independent `docs-site` package stays outside the plan.

| Suite | Why it is in the plan | Command |
| --- | --- | --- |
| `api` | `packages/shared/src/types.ts` → `shared` → `api` | `npm test --workspace api` |
| `shared` | `packages/shared/src/types.ts` → `shared` | `npm test --workspace shared` |
| `ui` | `packages/shared/src/types.ts` → `shared` → `ui` | `npm test --workspace ui` |

```text
packages/shared/src/types.ts
             │
           shared
          ╱      ╲
        api       ui
```

The plan assumes each consuming package declares every cross-package dependency used by its code or tests.
