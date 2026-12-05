#!/usr/bin/env python3
"""Run only in the project owner's Google Cloud Shell. No credentials are written to disk."""
import json, subprocess, urllib.request, urllib.error, urllib.parse
PROJECT='mestizo-inventory'
token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def request(url,data=None,method=None):
    req=urllib.request.Request(url,data=None if data is None else json.dumps(data).encode(),headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'},method=method)
    with urllib.request.urlopen(req) as response:
        return json.load(response)
billing=request('https://cloudbilling.googleapis.com/v1/projects/'+PROJECT+'/billingInfo')
if billing.get('billingEnabled') is not False:
    raise SystemExit('STOP: Could not verify that billing is disabled.')
email=input('Enter the EXISTING Firebase Authentication administrator email (not password): ').strip()
users=request('https://identitytoolkit.googleapis.com/v1/projects/'+PROJECT+'/accounts:lookup',{'email':[email]}).get('users',[])
if len(users)!=1 or users[0].get('disabled') or users[0].get('email','').casefold()!=email.casefold():
    raise SystemExit('STOP: No unique enabled existing authentication user matched.')
uid=users[0]['localId']
path='projects/'+PROJECT+'/databases/(default)/documents/admins/'+uid
url='https://firestore.googleapis.com/v1/'+path
try:
    request(url)
    print('Existing administrator role verified.')
except urllib.error.HTTPError as e:
    if e.code!=404: raise
    if input('Grant global Mestizo Inventory administrator role to '+email+'? Type YES: ')!='YES':
        raise SystemExit('Cancelled.')
    request(url+'?currentDocument.exists=false',{'fields':{'enabled':{'booleanValue':True}}},'PATCH')
    print('Administrator role created. No passwords or billing settings were changed.')
print('Sign in at https://mestizo-inventory.web.app using the existing app account.')
