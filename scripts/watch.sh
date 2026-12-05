#!/usr/bin/env bash
# "Is the plant actually sending?" monitor.
# Every few seconds, prints the latest reading and the last 5 events from Supabase cloud.
#
#   scripts/watch.sh            # refresh every 3 s, Ctrl-C to stop
#   scripts/watch.sh --once     # print once and exit
#
# Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from handover.txt (gitignored, never committed).
# Override the path with HANDOVER=/path/to/handover.txt, the interval with WATCH_INTERVAL=5.
# Needs curl and jq (jq ships with macOS 15+; otherwise `brew install jq`).
set -u

HANDOVER="${HANDOVER:-$(cd "$(dirname "$0")/.." && pwd)/handover.txt}"
INTERVAL="${WATCH_INTERVAL:-3}"
LIVE_S=90 # readings arrive about once a minute, so older than this means it has stopped

[ -r "$HANDOVER" ] || { echo "Can't read $HANDOVER (set HANDOVER=...)" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required (brew install jq)" >&2; exit 1; }

KEY=$(grep -m1 '^SUPABASE_SERVICE_ROLE_KEY=' "$HANDOVER" | cut -d= -f2- | tr -d '[:space:]')
URL=$(grep -m1 '^SUPABASE_URL=' "$HANDOVER" | cut -d= -f2- | tr -d '[:space:]')
[ -n "$KEY" ] && [ -n "$URL" ] || { echo "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not found in $HANDOVER" >&2; exit 1; }

# The key goes to curl on stdin (-K -), so it never shows up in `ps`.
get() {
    printf 'header = "apikey: %s"\nheader = "Authorization: Bearer %s"\n' "$KEY" "$KEY" |
        curl -sS --fail-with-body --max-time 5 -K - "$URL/rest/v1/$1"
}

# jq helper: seconds since a Supabase timestamp like 2026-12-05T14:08:15.038724+00:00
AGE='def age: now - (sub("\\.[0-9]+"; "") | sub("\\+00:00$"; "Z") | fromdateiso8601) | floor;
     def ago: if . < 120 then "\(.)s ago" elif . < 7200 then "\(./60|floor)m ago" else "\(./3600|floor)h ago" end;
     def hms: .[11:19];'

tick() {
    local dev rd ev
    dev=$(get "devices?select=plant_name,last_seen_at&order=created_at&limit=1") || { echo "devices: $dev"; return; }
    rd=$(get "readings?select=id,created_at,moisture,temp_c,humidity,distance_cm,presence,light&order=created_at.desc&limit=1") || { echo "readings: $rd"; return; }
    ev=$(get "events?select=id,created_at,kind,detail&order=created_at.desc&limit=5") || { echo "events: $ev"; return; }

    echo "Sprout watch  $(date '+%H:%M:%S')  (every ${INTERVAL}s, Ctrl-C to stop)"
    echo
    jq -rn --argjson d "$dev" --argjson r "$rd" --argjson live "$LIVE_S" "$AGE"'
        ($d[0].last_seen_at // null) as $seen
        | ($r[0] // null) as $x
        | (if $x then ($x.created_at | age) else null end) as $ra
        | (if $ra != null and $ra < $live then "SENDING   (last reading \($ra)s ago)"
           else "NOT SENDING   (no reading in the last \($live)s)" end),
          "last_seen_at: " + (if $seen then "\($seen | hms) UTC, \($seen | age | ago)" else "never" end),
          "",
          "Latest reading" + (if $x then "  #\($x.id)  \($x.created_at | hms) UTC  (\($ra | ago))" else ": none" end),
          (if $x then
             "  moisture \($x.moisture // "-")   temp \($x.temp_c // "-")°C   humidity \($x.humidity // "-")%",
             "  distance \($x.distance_cm // "-") cm   presence \(if $x.presence == null then "-" else $x.presence end)   light \($x.light // "-")"
           else empty end)'
    echo
    echo "Last 5 events"
    jq -r "$AGE"'
        if length == 0 then "  none"
        else .[] | "  #\(.id)  \(.created_at | hms)  \(.created_at | age | ago | .[0:10] | . + " " * (10 - length))  \(.kind)  \(if .detail == {} then "" else (.detail | tojson) end)"
        end' <<<"$ev"
}

if [ "${1:-}" = "--once" ]; then
    tick
    exit
fi

trap 'echo; exit 0' INT TERM
while :; do
    sleep "$INTERVAL" & timer=$! # runs alongside the fetch, so a refresh lands every INTERVAL seconds
    out=$(tick 2>&1)
    printf '\033[H\033[2J%s\n' "$out"
    wait "$timer"
done
