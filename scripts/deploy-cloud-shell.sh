#!/usr/bin/env bash
# Run in the official Firebase / Google Cloud Shell, signed into the project owner's account.
set -euo pipefail
cd "$(dirname "$0")/.."
project=mestizo-inventory
echo "Preparing the existing Mestizo Inventory Firebase project. No new project or billing account will be created."
for cmd in gcloud firebase node npm python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd. Use the Firebase console Cloud Shell."; exit 1; }; done
billing="$(gcloud billing projects describe "$project" --format='value(billingEnabled)')"
case "$billing" in False|false) echo "Verified: Cloud Billing is disabled.";; *) echo "STOP: Could not confirm a no-billing project. Do not enable billing."; exit 1;; esac
location="$(gcloud firestore databases describe --project="$project" --database='(default)' --format='value(locationId)')"
[[ "$location" == europe-west2 ]] || { echo "STOP: Existing database location could not be verified as europe-west2."; exit 1; }
python3 - <<'PY'
import json, pathlib, subprocess, urllib.request, urllib.error
project = 'mestizo-inventory'
token = subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def request(url, payload=None, method=None):
    req = urllib.request.Request(url, data=None if payload is None else json.dumps(payload).encode(), headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'}, method=method)
    with urllib.request.urlopen(req) as r:
        return json.load(r)
base = 'https://firebase.googleapis.com/v1beta1/projects/'+project
apps = request(base+'/webApps').get('apps',[])
if len(apps)!=1:
    raise SystemExit('STOP: Expected exactly one registered Firebase web app. Verify the existing web app in Project settings.')
config=request(base+'/webApps/'+apps[0]['appId']+'/config')
if config.get('projectId')!=project or not all(config.get(k) for k in ('apiKey','appId','authDomain')):
    raise SystemExit('STOP: Firebase browser configuration did not match the project.')
env={'VITE_FIREBASE_API_KEY':config['apiKey'],'VITE_FIREBASE_APP_ID':config['appId'],'VITE_FIREBASE_AUTH_DOMAIN':config['authDomain'],'VITE_FIREBASE_PROJECT_ID':project,'VITE_USE_EMULATORS':'false'}
pathlib.Path('.env.local').write_text(''.join(k+'='+json.dumps(v)+'\n' for k,v in env.items()))
print('Verified existing web app and wrote its public SDK configuration locally.')
PY
# Never connect the emulator suite to production. All test data uses demo-mestizo-inventory.
npm ci
node --test tests/camden-import.test.js
npm run test:rules
VITE_USE_EMULATORS=false npm run build
echo "Tests and build passed. Deploy only to $project, preserving main and billing settings."
read -r -p "Type DEPLOY to approve publishing these rules, indexes and Hosting files: " choice
[[ "$choice" == DEPLOY ]] || { echo "Cancelled before deployment."; exit 0; }
firebase deploy --project "$project" --only firestore:rules,firestore:indexes,hosting
echo "Deployment command completed. The Firebase console remains the authority for release status."
echo "Open https://mestizo-inventory.web.app after setting up the existing administrator role."
echo "Initial catalogue setup is a ONE-TIME operation. Do not import the inventory for every count."
