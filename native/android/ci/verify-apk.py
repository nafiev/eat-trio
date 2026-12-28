"""CI candidate only: verify package, permission surface, tests and assets."""
from pathlib import Path
from apk_assets import verify_assets
from zipfile import ZipFile
import json
import re
import sys
import xml.etree.ElementTree as ET

if len(sys.argv) not in (5, 6):
    sys.exit('Usage: verify-apk.py APK INVENTORY BADGING PERMISSIONS [Debug|Release]')
apk, inventory_file, badging_file, permissions_file = map(Path, sys.argv[1:5])
variant = sys.argv[5] if len(sys.argv) == 6 else 'Debug'
assert variant in ('Debug', 'Release'), "unexpected build variant"
badging = badging_file.read_text()
assert re.search(r"package: name='org\.nafiev\.eattrio' versionCode='6' versionName='0\.2\.5-pilot'", badging), "unexpected APK identity"
assert "sdkVersion:'28'" in badging and "targetSdkVersion:'36'" in badging
if variant == 'Release':
    assert 'application-debuggable' not in badging, 'release cannot be debuggable'
permissions = set(re.findall(r"uses-permission(?:-sdk-23)?: name='([^']+)'", permissions_file.read_text()))
allowed = {
    'android.permission.health.READ_TOTAL_CALORIES_BURNED',
    'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
    'org.nafiev.eattrio.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    'android.permission.RECORD_AUDIO',
    'android.permission.INTERNET',
    'android.permission.REQUEST_INSTALL_PACKAGES',
}
required = {p for p in allowed if p.startswith('android.permission.')}
assert required <= permissions <= allowed, f"unexpected merged permission set {permissions}"
inventory = json.loads(inventory_file.read_text())
expected = {'assets/'+f['path']:f for f in inventory['files']}
with ZipFile(apk) as z:
    profiles = verify_assets(z, expected, variant)
assert {'assets/native-panel.mjs','assets/native-backup.mjs','assets/native-voice.mjs','assets/native-ai.mjs','assets/native-update.mjs','assets/native-update.css','assets/src/native-calories.mjs','assets/src/nutrition-v2.js','assets/src/nutrition-ui.mjs','assets/src/ingredient-estimate.js'} <= set(expected)
assert {'assets/src/interaction.css','assets/src/pwa-update.css'} <= set(expected)
assert 'assets/sw.js' not in expected and 'assets/_headers' not in expected
tests = failures = errors = skipped = 0
for file in (Path('native/android/project/app/build/test-results') / f'test{variant}UnitTest').glob('TEST-*.xml'):
    suite = ET.parse(file).getroot()
    tests += int(suite.get('tests', 0))
    failures += int(suite.get('failures', 0))
    errors += int(suite.get('errors', 0))
    skipped += int(suite.get('skipped', 0))
assert tests > 0 and failures == errors == skipped == 0, f"JUnit tests={tests} failures={failures} errors={errors} skipped={skipped}"
print(f'APK package/version/sdk/permissions PASS, {len(expected)}/{len(expected)} exact shell asset bytes, {profiles} release-only ART profiles, JUnit {tests}/{tests} PASS')
