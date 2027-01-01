#!/bin/sh
# The first process of the machine. It shuts the old side in, and starts the runner again when that falls over.
set -eu
umask 077
mkdir -p /run/runner /work
chmod 711 /work

# The old side can answer our runner and begin nothing: not to the internet, not to our own ports, not to the address where a cloud
# machine finds its keys. When this cannot be set, the machine does not start.
for t in iptables ip6tables; do
  $t -A OUTPUT -m owner --uid-owner old -m conntrack --ctstate ESTABLISHED -j ACCEPT
  $t -A OUTPUT -m owner --uid-owner old -j REJECT
done

export RUNNER_OLD_USER=1994
export RUNNER_EMULATOR="setpriv --reuid=old --regid=old --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs --pdeathsig=KILL /opt/dosbox/dosbox"
tries=0
while :; do
  # 0 says that somebody else has the shop now, or that it is over.
  if /usr/local/bin/runner; then exit 0; fi
  tries=$((tries + 1))
  if [ "$tries" -ge 10 ]; then exit 1; fi
  pkill -KILL -u old || true
  sleep 1
done
