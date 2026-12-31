# tla2tools.jar

The TLA+ checker that our numbers in `docs/spikes/2f.md` were measured with: TLC, build `209da27` (version 1.8.0).

- From: https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar, read on Dec 30, 2026.
- SHA-256: `649f217632db06cd5ae2f6e4fc82a0ea0872e6471f7b6b59fe19a3e02db5abdf`. `spec/check.sh` checks it before every run.
- Licence: MIT. The licences of it and of the parts inside it are in the file itself (`License.txt`, `CommonsMath-LICENSE.txt`, `jline-LICENSE.txt`, `META-INF/LICENSE.md`).
- Why it is here: its makers put a new build under the same address after each change, so a download with a fixed hash stops working. A newer build from Dec 31, 2026 (`7695719`) gave the same results.
