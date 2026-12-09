#!/usr/bin/env bash
# Run once from an authenticated Cloud Shell in this checkout. Never print credentials.
set -euo pipefail
project=mestizo-inventory
repo=saga00-design/mestizo-inventory
name=mestizo-hosting-deploy
sa="$name@$project.iam.gserviceaccount.com"
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
  echo "First sign in using: gh auth login --hostname github.com --web"
  exit 1
fi
if [[ ! -f .env.local ]]; then
  echo "Missing .env.local; run from the working deployment checkout."
  exit 1
fi
# Validate local public Firebase config before creating credentials.
node --env-file=.env.local -e 'if (!process.env.VITE_FIREBASE_API_KEY || !process.env.VITE_FIREBASE_APP_ID || (process.env.VITE_FIREBASE_PROJECT_ID && process.env.VITE_FIREBASE_PROJECT_ID !== "mestizo-inventory")) process.exit(1)'
node --env-file=.env.local -e 'process.stdout.write(process.env.VITE_FIREBASE_API_KEY)' | gh secret set VITE_FIREBASE_API_KEY --repo "$repo"
node --env-file=.env.local -e 'process.stdout.write(process.env.VITE_FIREBASE_APP_ID)' | gh secret set VITE_FIREBASE_APP_ID --repo "$repo"
if ! gcloud iam service-accounts describe "$sa" --project="$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$name" --display-name="Mestizo GitHub Hosting deployment" --project="$project"
fi
for role in roles/firebasehosting.admin roles/serviceusage.apiKeysViewer; do
  gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$sa" --role="$role" --condition=None --quiet >/dev/null
done
# Do not create a new long-lived key on repeat runs if a secret already exists.
if gh secret list --repo "$repo" | awk '{print $1}' | grep -Fxq FIREBASE_HOSTING_DEPLOY_KEY; then
  echo "Hosting credential already exists. No additional key created."
else
  umask 077
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  gcloud iam service-accounts keys create "$tmp/key.json" --iam-account="$sa" --project="$project"
  if ! gh secret set FIREBASE_HOSTING_DEPLOY_KEY --repo "$repo" < "$tmp/key.json"; then
    keyid="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).private_key_id)' "$tmp/key.json")"
    gcloud iam service-accounts keys delete "$keyid" --iam-account="$sa" --project="$project" --quiet
    exit 1
  fi
fi
echo "GitHub secrets configured. Ready for automatic Hosting deployment on the next push."
