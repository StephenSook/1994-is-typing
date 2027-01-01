# One DOSBox-X from Debian, with a screen that nobody sees, for the one test in docs/spikes/cjk.md.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update && apt-get install -y --no-install-recommends \
      dosbox-x=2025.02.01+dfsg-3 xvfb xdotool imagemagick python3-minimal libpython3-stdlib procps
RUN useradd -m dos
USER dos
WORKDIR /home/dos
