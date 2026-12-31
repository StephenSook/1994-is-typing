#!/usr/bin/env bash
set -eu

sha=649f217632db06cd5ae2f6e4fc82a0ea0872e6471f7b6b59fe19a3e02db5abdf
url=https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar
if [[ ! -f ${TLA_JAR:-} ]]; then
    echo "Set TLA_JAR to TLA+ 1.8.0 $url (SHA-256 $sha)" >&2
    exit 2
fi
actual=$(shasum -a 256 < "$TLA_JAR")
if [[ ${actual%% *} != "$sha" ]]; then
    echo "Wrong TLA_JAR. Expected SHA-256 $sha for $url" >&2
    exit 2
fi

dir=$(dirname "$0")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$dir/Save.tla" "$tmp/"
run() {
    local design=$1 workers=$2 expected=$3 code=0 log="$tmp/$1.log"
    echo "Design $design"
    /usr/bin/java -XX:+UseParallelGC -Xmx1g -cp "$TLA_JAR" tlc2.TLC \
        -workers "$workers" -metadir "$tmp/states-$design" -noGenerateSpecTE \
        -difftrace -config "$tmp/$design.cfg" "$tmp/Save.tla" > "$log" 2>&1 || code=$?
    cat "$log"
    if [[ $design == E ]]; then
        [[ $code == 0 ]] &&
            grep -q 'Model checking completed. No error has been found' "$log" &&
            grep -q 'temporal properties for the complete state space' "$log" &&
            grep -Eq '[1-9][0-9,]+ distinct states found' "$log"
    else
        [[ $code == 12 ]] &&
            grep -Fq "Invariant $expected is violated" "$log" &&
            grep -q '^State 2:' "$log"
    fi
}

# Target actual losses. In A the early promise alone would stop the search before the crash.
broken() {
    cat > "$tmp/$1.cfg" <<EOF_CFG
SPECIFICATION Spec
CONSTANTS Design = "$1" Sales = 2 History = FALSE LossLimit = 1
INVARIANT $2
EOF_CFG
    run "$1" 1 "$2"
}

if [[ $# == 0 ]]; then
    broken A NoLossOnCrash
    broken B NeverDoubled
    broken C NeverLost
    broken D NeverLost
    cp "$dir/Save.cfg" "$tmp/E.cfg"
elif [[ $# == 1 && $1 == --large ]]; then
    sed 's/LossLimit = 3/LossLimit = 4/' "$dir/Save.cfg" > "$tmp/E.cfg"
else
    echo "Usage: $0 [--large]" >&2
    exit 2
fi
run E 4 none
