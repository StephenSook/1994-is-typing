"""Where does a guest credential come to rest? Sends made-up ones by three roads, then looks in the logs.

    python3 spikes/2e/logs.py send     needs the access log of the test environment switched on, and the probe functions
    python3 spikes/2e/logs.py look     some minutes later
"""
import json, sys, time, uuid

import api

NOTE = api.SECRET_DIR / "log-markers.json"
if sys.argv[1:] == ["send"]:
    b, mark = api.Backend(), {}
    for road in ("body", "header", "address"):
        for call in ("fast", "slow", "error"):
            m = mark[f"{road} {call}"] = f"madeup{uuid.uuid4().hex}"
            fn = {"fast": "read_job", "slow": "probe_slow", "error": "probe_error"}[call]
            args = {"job_id": str(uuid.uuid4())} if call == "fast" else {}
            if road == "address":
                a = b.send("GET", f"/rest/rpc/{fn}?" + "&".join(f"{k}={v}" for k, v in {**args, "guest_credential": m}.items()))
            else:
                a = b.rpc(fn, {**args, "guest_credential": m if road == "body" else "x"}, {"X-Guest-Credential": m} if road == "header" else {})
            print(f"{road:8} {call:6} {a.status} {a.code or ''}")
    NOTE.write_text(json.dumps({"at": int(time.time() * 1000) - 5000, "mark": mark}))
else:
    note = json.loads(NOTE.read_text())
    for log in ("access-logs", "database-logs"):
        events = json.loads(api.aws("logs", "filter-log-events", "--log-group-name", f"/aws/amplifygen3/{api.APP}/{api.ENV}/{log}",
                                    "--start-time", str(note["at"]), "--output", "json"))["events"]
        text = "\n".join(e["message"] for e in events)
        print(f"{log}: {len(events)} lines")
        for road, m in note["mark"].items():
            print(f"  {road:16} {'FOUND' if m in text else 'not found'}")
