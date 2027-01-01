# Going back to an earlier version

Tested on the preview address on Dec 30. Nothing is built again; the address only points at an earlier deployment.

```bash
export AWS_REGION=us-east-1
aws amplifygen3 deployment list --app 1994-is-typing --env preview
aws amplifygen3 rollback --app 1994-is-typing --env preview --id <the one that is live and broken>
scripts/deploy --check <address> --commit <commit of the earlier version>
```

The check compares the bytes of every file with the list that the build wrote (`target/deploys/`). Without that list it builds the commit again in a clean copy. Settings such as `VITE_BACKEND_URL` must then be the same as at the deploy.

To go forward again, or to pick one version:

```bash
aws amplifygen3 deployment promote --app 1994-is-typing --env preview --id <deployment>
scripts/deploy --check <address> --commit <commit>
```

| Step | Result |
|---|---|
| Deploy A, commit 83525c43e506 | 200 |
| Deploy B, commit 250ddeb97cbe | 200, page names B |
| `rollback` | page names A after at most 11 s, in all three stored forms (plain, gzip, br and zstd) |
| `promote` B | page names B after at most 11 s |
| `rollback --yes` | refused, there is no such option. The check said NOT OK, as it should |

Still open: the same with a database behind it, and one real save after going back.

- A rollback leaves automatic promotion on. The next deploy goes live over it.
- The broken version keeps answering at its own address.
- `production` needs a person's yes: `scripts/deploy --env production --yes-production`.
