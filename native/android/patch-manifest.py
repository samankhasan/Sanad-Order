# Adds the Google sign-in deep link (com.sanadcompany.sanadorder://login-callback) to MainActivity,
# and the location permission used when a member saves a delivery location ("Use my current location").
import re, sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
if 'login-callback' not in s:
    filt = '''
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.sanadcompany.sanadorder" android:host="login-callback" />
            </intent-filter>
'''
    # insert right before the closing tag of the MainActivity <activity> element
    s, n = re.subn(r'(<activity[^>]*\.MainActivity[\s\S]*?)(\s*</activity>)', lambda m: m.group(1) + filt + m.group(2), s, count=1)
    if n != 1:
        sys.exit('MainActivity not found in manifest')
    open(p, 'w', encoding='utf-8').write(s)
perms = ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION']
missing = [x for x in perms if x not in s]
if missing:
    lines = ''.join(f'    <uses-permission android:name="{x}" />\n' for x in missing)
    s = s.replace('</manifest>', lines + '</manifest>', 1)
    open(p, 'w', encoding='utf-8').write(s)
print('deep link + location permission ok')

# GPS is useful but not required: without this, Play hides the app from devices with no GPS
# (most tablets, Chromebooks / desktop) because the location permissions imply the hardware.
if 'xmlns:tools=' not in s:
    s = s.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ', 1)
feats = ['android.hardware.location', 'android.hardware.location.gps', 'android.hardware.location.network']
add = ''.join(f'    <uses-feature android:name="{f}" android:required="false" tools:node="replace" />\n'
              for f in feats if f'"{f}"' not in s)
if add:
    s = s.replace('</manifest>', add + '</manifest>', 1)
    open(p, 'w', encoding='utf-8').write(s)
print('location hardware optional ok')
