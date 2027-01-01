# Going back to an earlier version

Tested on the preview address on Dec 30. Nothing is built again; the address only points at an earlier deployment.

```bash
export AWS_REGION=us-east-1
aws amplifygen3 deployment list --app 1994-is-typing --env preview
aws amplifygen3 rollback --app 1994-is-typing --env preview --id <the one that is live and broken>
scripts/deploy --check <address> --commit <commit of the earlier version>
```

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

## Practice on GitHub Pages

If AWS stops serving the site, the [practice copy](https://stephensook.github.io/1994-is-typing/) still runs the old program in the browser. Entries stay in that browser. Shop history, undo, sharing and owner setup need the main site.

In repository Settings, open Pages and set Source to GitHub Actions. Under Actions, run "Practice on Pages" by hand from a tested branch. A push to `release` also publishes it. For a rollback, run the workflow from a known good tag that contains it. This does not change AWS.

Open the link in a clean browser. Tap Start practice, wait for the example, then choose Your turn and save a name. Check for "Saved in this browser" and open the receipt to see three ticks. Reload, start practice again and find the same name.
