# syntax=docker/dockerfile:1
# One old DOS program in one small machine: DOSBox Staging 0.83.1 for x86-64, our print helper, nothing else.
# Build:  docker build --platform linux/amd64 -t 1994-emulator emulator
# Run:    docker run --init --network none --cap-drop ALL --security-opt no-new-privileges -m 512m -e TZ=<time zone of the shop> \
#           -v <program folder>:/program:ro 1994-emulator start.sh /program /tmp/c "keyboard_layout=us:437" "PROGRAM.EXE"
# The web address of the emulator has no password. It listens on 127.0.0.1 inside the machine only. Never publish its port.

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS helper
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update && apt-get install -y --no-install-recommends nasm
COPY prncatch.asm /
RUN nasm -f bin -w+error -o /PRNCATCH.COM /prncatch.asm

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS fetch
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils
RUN curl -fsSL -o /d.tar.xz https://github.com/dosbox-staging/dosbox-staging/releases/download/v0.83.1/dosbox-staging-linux-x86_64-v0.83.1.tar.xz \
 && echo "3c7c925e28a5c88ae9f9f1a315ad07d91176b135fbe5f6f240eeee148ed176b0  /d.tar.xz" | sha256sum -c - \
 && mkdir -p /opt/dosbox && tar -xJf /d.tar.xz -C /opt/dosbox --strip-components=1

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS machine
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update && apt-get install -y --no-install-recommends \
      procps tzdata libasound2t64 libgl1 libegl1 libx11-6 libxext6 libxi6 libxcursor1 \
      libxrandr2 libxss1 libxkbcommon0 libpulse0 libudev1 libdbus-1-3
COPY --from=fetch /opt/dosbox /opt/dosbox
RUN ln -s /opt/dosbox/dosbox /usr/local/bin/dosbox && useradd -m dos
COPY --from=helper /PRNCATCH.COM /opt/x/PRNCATCH.COM
COPY machine.conf SOURCE.md /opt/
COPY start.sh /usr/local/bin/start.sh
USER dos
WORKDIR /home/dos

# Only for the tests in spikes/ and programs/_tools: the same machine with Python. Build it with --target test.
FROM machine AS test
USER root
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update && apt-get install -y --no-install-recommends python3-minimal libpython3-stdlib
USER dos

FROM machine
