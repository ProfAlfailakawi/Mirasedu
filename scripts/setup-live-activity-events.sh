#!/usr/bin/env bash
# One-time setup of the exam / project Live Activity's wake-ups: `bash scripts/setup-live-activity-events.sh [--promote]`,
# AFTER the merged server is deployed. Safe to run again: it creates only what is missing, and makes no new Cloud Run
# revision when the values are already there. It never changes the active gcloud account (pass --account yourself through
# CLOUDSDK_CORE_ACCOUNT if the owner's account is not the active one).
#
# Cost: Cloud Tasks' first million operations a month are free. No Scheduler job, no Eventarc and no always-on CPU (the
# service keeps throttled CPU and scales to zero): the server books each wake-up itself, a few per person per exam.
#   - one queue; every wake is signed with a Google OIDC token by one dedicated service account;
#   - the server accepts a wake only from that account, with an audience on this service's own hosts.
#
# miras-api has its traffic pinned to a tagged revision, so changing its environment makes a NEW revision that receives NO
# traffic. The script checks first that the serving revision is the latest one (so nothing else is waiting to go live), and
# without --promote it stops after the update and prints the revision to smoke-test; with --promote it then moves 100% of
# the traffic to it and keeps the `live` tag on it.
set -euo pipefail
PROJECT=meras-320eb
REGION=us-central1
SERVICE=miras-api
QUEUE=miras-live-wake
SA_NAME=miras-live-trigger
SA="$SA_NAME@$PROJECT.iam.gserviceaccount.com"
TAG=live
PROMOTE=0
[ "${1:-}" = "--promote" ] && PROMOTE=1

ACTIVE="$(gcloud config get-value account 2>/dev/null)"
echo "Active gcloud account: $ACTIVE (it is not changed by this script)"

# Read-only look first: which revision serves, and which container.
CURRENT="$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json)"
read -r LATEST SERVING_REV < <(python3 -c '
import json, sys
d = json.load(sys.stdin)
st = d["status"]
full = [t for t in st.get("traffic", []) if t.get("percent") == 100]
print(st.get("latestReadyRevisionName", ""), (full[0].get("revisionName") or st.get("latestReadyRevisionName", "")) if full else "")
' <<<"$CURRENT")
# A revision waiting without traffic is only acceptable when it is the one this script made (checked below) and --promote
# was asked for.
WAITING=0
[ -n "$LATEST" ] && [ "$LATEST" != "$SERVING_REV" ] && WAITING=1
[ -n "$LATEST" ] || { echo "The service has no ready revision; stopping." >&2; exit 1; }
RUNTIME_SA="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["spec"]["template"]["spec"].get("serviceAccountName",""))' <<<"$CURRENT")"
[ -n "$RUNTIME_SA" ] || { echo "The service has no runtime service account; stopping." >&2; exit 1; }
# The container that serves is the one that listens on a port (a sidecar does not). With a single, unnamed container no
# --container flag is needed.
SERVING="$(python3 -c '
import json, sys
cs = json.load(sys.stdin)["spec"]["template"]["spec"]["containers"]
serving = [c for c in cs if c.get("ports")] or cs
print(serving[0].get("name", "") if len(cs) > 1 else "")
' <<<"$CURRENT")"

# The wake goes straight to the service's run.app address (a POST is never redirected), and the token's audience is that
# URL, so the audience hosts are the service's own addresses.
WAKE_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["status"]["url"])' <<<"$CURRENT")/api/miras-live/wake"
HOSTS="$(python3 -c '
import json, sys
from urllib.parse import urlparse
d = json.load(sys.stdin)
urls = [d["status"]["url"]] + json.loads(d["metadata"].get("annotations", {}).get("run.googleapis.com/urls", "[]"))
print("|".join(sorted({urlparse(u).netloc for u in urls})))
' <<<"$CURRENT")"
WANTED=("LIVE_WAKE_QUEUE=projects/$PROJECT/locations/$REGION/queues/$QUEUE" "LIVE_WAKE_URL=$WAKE_URL" "LIVE_TRIGGER_SA=$SA" "LIVE_EVENTS_HOSTS=$HOSTS")
ENV_SET=0
python3 -c '
import json, sys
want = dict(a.split("=", 1) for a in sys.argv[2:])
cs = json.load(sys.stdin)["spec"]["template"]["spec"]["containers"]
serving = [c for c in cs if (c.get("name") == sys.argv[1] if sys.argv[1] else True)][0]
env = {e["name"]: e.get("value") for e in serving.get("env", [])}
sys.exit(0 if all(env.get(k) == v for k, v in want.items()) else 1)
' "$SERVING" "${WANTED[@]}" <<<"$CURRENT" && ENV_SET=1
if [ "$WAITING" = 1 ] && { [ "$ENV_SET" = 0 ] || [ "$PROMOTE" = 0 ]; }; then
  echo "The revision serving all traffic ($SERVING_REV) is not the latest ready one ($LATEST): something is waiting to go live. Stopping (re-run with --promote only for the revision this script made)." >&2
  exit 1
fi

gcloud services enable cloudtasks.googleapis.com --project="$PROJECT"

gcloud iam service-accounts describe "$SA" --project="$PROJECT" >/dev/null 2>&1 || {
  gcloud iam service-accounts create "$SA_NAME" --project="$PROJECT" --display-name="Miras Live Activity wake-ups"
  sleep 20 # a new account takes a moment to be known to IAM
}
# It may call this one service, and nothing else.
gcloud run services add-iam-policy-binding "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --member="serviceAccount:$SA" --role=roles/run.invoker >/dev/null

if gcloud tasks queues describe "$QUEUE" --project="$PROJECT" --location="$REGION" >/dev/null 2>&1; then
  gcloud tasks queues update "$QUEUE" --project="$PROJECT" --location="$REGION" --max-attempts=3 \
    --max-concurrent-dispatches=5 --max-dispatches-per-second=10
else
  gcloud tasks queues create "$QUEUE" --project="$PROJECT" --location="$REGION" --max-attempts=3 \
    --max-concurrent-dispatches=5 --max-dispatches-per-second=10
fi

# The server books the tasks: it may add to this queue only, and sign a task as the trigger account.
gcloud tasks queues add-iam-policy-binding "$QUEUE" --project="$PROJECT" --location="$REGION" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/cloudtasks.enqueuer >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$SA" --project="$PROJECT" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/iam.serviceAccountUser >/dev/null

if [ "$ENV_SET" = 1 ]; then
  echo "The four LIVE_* variables are already set; no new revision."
  if [ "$WAITING" = 1 ] && [ "$PROMOTE" = 1 ]; then
    gcloud run services update-traffic "$SERVICE" --project="$PROJECT" --region="$REGION" --to-revisions="$LATEST=100"
    gcloud run services update-tags "$SERVICE" --project="$PROJECT" --region="$REGION" --update-tags="$TAG=$LATEST"
  fi
else
  CONTAINER_FLAG=()
  [ -n "$SERVING" ] && CONTAINER_FLAG=(--container="$SERVING")
  # --no-traffic keeps the pinned traffic exactly where it is; the new revision is tested first.
  gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --no-traffic ${CONTAINER_FLAG[@]+"${CONTAINER_FLAG[@]}"} \
    --update-env-vars="^;^$(IFS=';'; echo "${WANTED[*]}")"
  NEW="$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format='value(status.latestCreatedRevisionName)')"
  echo "New revision $NEW has no traffic. Smoke-test it, then re-run with --promote (or: gcloud run services update-traffic $SERVICE --to-revisions=$NEW=100 and move the '$TAG' tag)."
  if [ "$PROMOTE" = 1 ]; then
    gcloud run services update-traffic "$SERVICE" --project="$PROJECT" --region="$REGION" --to-revisions="$NEW=100"
    gcloud run services update-tags "$SERVICE" --project="$PROJECT" --region="$REGION" --update-tags="$TAG=$NEW"
  fi
fi
echo "Done. Undo with: gcloud tasks queues delete $QUEUE --location=$REGION; gcloud iam service-accounts delete $SA; remove the four LIVE_* variables from the service."
