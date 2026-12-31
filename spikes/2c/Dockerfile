# The emulator image of test 2a, plus what the runner needs: Python and a Postgres client library.
# The base is Debian trixie with DOSBox Staging 0.83.1 for x86-64 in /opt/dosbox and a user "dos". SHA-256 of its archive:
# 3c7c925e28a5c88ae9f9f1a315ad07d91176b135fbe5f6f240eeee148ed176b0
FROM oldpc-dosbox:0.83.1
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-psycopg2 procps && rm -rf /var/lib/apt/lists/*
USER dos
