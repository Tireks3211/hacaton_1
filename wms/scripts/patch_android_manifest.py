from pathlib import Path
import re

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.exists():
    raise SystemExit("Android project is missing. Run: npx cap add android")

content = manifest.read_text(encoding="utf-8")
permissions = [
    "    <uses-permission android:name=\"android.permission.INTERNET\" />",
    "    <uses-permission android:name=\"android.permission.CAMERA\" />",
    "    <uses-permission android:name=\"android.permission.RECORD_AUDIO\" />",
]
for permission in permissions:
    name = re.search(r'android:name="([^"]+)"', permission).group(1)
    if name not in content:
        content = content.replace("<application", permission + "\n    <application", 1)

if "android:usesCleartextTraffic=" not in content:
    content = content.replace("<application", '<application android:usesCleartextTraffic="true"', 1)

manifest.write_text(content, encoding="utf-8")
print("Android LAN and camera/microphone manifest permissions configured.")
