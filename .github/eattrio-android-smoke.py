"""Actual Android system UI smoke only; no provider calls, no media uploads."""
import os, re, subprocess, time, xml.etree.ElementTree as ET
PACKAGE = "org.nafiev.eattrio"
def adb(*args, timeout=20):
    p=subprocess.run([os.environ["ADB"],*args],check=True,capture_output=True,text=True,timeout=timeout)
    return p.stdout.strip()
def shell(*args, timeout=20): return adb("shell",*args,timeout=timeout)
def xml():
    shell("uiautomator","dump","/sdcard/eattrio-smoke.xml",timeout=15)
    return ET.fromstring(shell("cat","/sdcard/eattrio-smoke.xml"))
def labels(root): return sorted(set(v for n in root.iter("node") for v in (n.get("text",""),n.get("content-desc","")) if v))
def tap(*names, wait=35):
    end=time.monotonic()+wait; seen=[]
    while time.monotonic()<end:
        try:
            root=xml();seen=labels(root)
            for n in root.iter("node"):
                vs=(n.get("text",""),n.get("content-desc",""))
                if any(v.strip().casefold()==k.casefold() for v in vs for k in names):
                    coords=list(map(int,re.findall(r"\d+",n.get("bounds",""))))
                    if len(coords)==4:
                        shell("input","tap",str((coords[0]+coords[2])//2),str((coords[1]+coords[3])//2));return
        except (subprocess.SubprocessError,ET.ParseError): pass
        time.sleep(1)
    raise AssertionError(f"Could not find {names}; synthetic UI labels={seen}")
def wait_label(*names, wait=35):
    end=time.monotonic()+wait; seen=[]
    while time.monotonic()<end:
        try:
            seen=labels(xml())
            if any(n.casefold() in v.casefold() for v in seen for n in names): return
        except (subprocess.SubprocessError,ET.ParseError): pass
        time.sleep(1)
    raise AssertionError(f"Missing {names}; synthetic UI labels={seen}")
def focus():
    act=shell("dumpsys","activity","activities")
    win=shell("dumpsys","window","windows")
    return "\n".join(x.strip() for x in (act+"\n"+win).splitlines() if any(t in x for t in ("mResumedActivity","topResumedActivity","mCurrentFocus","mFocusedApp")))
def back(): shell("input","keyevent","4")
def assert_app(): assert PACKAGE in focus(),focus()
def snapshot():
    try:
        root=xml()
        return sorted(set(n.get("package","") for n in root.iter("node") if n.get("package"))),labels(root)
    except (subprocess.SubprocessError,ET.ParseError): return [],[]
def diagnostic():
    print("FOCUS",focus())
    packages,l=snapshot();print("UI PACKAGES",packages,"UI LABELS",l)
    logs=adb("logcat","-d","-t","500","ActivityTaskManager:I","ActivityManager:I","*:S")
    print("ACTIVITY EVENTS", "\n".join(line for line in logs.splitlines() if any(k in line.casefold() for k in ("photopicker","providers.media","documentsui",PACKAGE))) [-6000:])
def home():
    for _ in range(4):
        packages,l=snapshot()
        if PACKAGE in packages and "Gallery" in l: return
        if PACKAGE not in focus():
            back();time.sleep(1)
        else:
            back();time.sleep(1)
    shell("am","start","-W","-n",PACKAGE+"/.MainActivity")
    wait_label("Gallery");assert_app()
def picker():
    end=time.monotonic()+35
    last=""
    while time.monotonic()<end:
        act=focus()
        packages,l=snapshot()
        last=act+" | "+str(packages)+" | "+str(l)
        # Only actual media provider PhotoPicker, not generic DocumentsUI.
        actual=re.search(r"photopicker|providers\\.media",act+" "+str(packages),re.I)
        if actual and not re.search(r"documentsui",act,re.I):
            print("PICKER EVIDENCE",last)
            return True
        time.sleep(1)
    print("PICKER TIMEOUT",last);diagnostic();return False
results={}
print("Android SDK",shell("getprop","ro.build.version.sdk"))
shell("am","start","-W","-n",PACKAGE+"/.MainActivity")
wait_label("Gallery");assert_app();results["startup"]="PASS";print("PASS actual app started")
tap("Text");wait_label("Back");back();wait_label("Gallery");assert_app()
results["back"]="PASS";print("PASS Android KEYCODE_BACK from Text to app Home (not OEM edge swipe)")
try:
    tap("Gallery")
    if picker():
        results["picker"]="PASS"
        back();wait_label("Gallery");assert_app();results["picker_cancel"]="PASS"
        print("PASS system Photo Picker and cancellation")
    else: results["picker"]="INCONCLUSIVE_OR_FAILED";home()
except (AssertionError,subprocess.SubprocessError,ET.ParseError) as e:
    results["picker"]="INCONCLUSIVE_OR_FAILED";print("PICKER ERROR",str(e));diagnostic();home()
try:
    home();tap("Voice");tap("Record audio")
    tap("While using the app","Only this time","Allow")
    permission=shell("dumpsys","package",PACKAGE)
    assert re.search(r"android\\.permission\\.RECORD_AUDIO: granted=true",permission),"RECORD_AUDIO grant not confirmed"
    results["microphone_permission"]="PASS";print("PASS runtime mic permission grant")
    wait_label("Stop recording");time.sleep(2)
    tap("Stop recording")
    wait_label("Recording ready","Record again")
    assert_app();results["microphone_record_stop"]="PASS"
    print("PASS native MediaRecorder record/stop UI; virtual silence only; no provider")
    back();wait_label("Gallery");assert_app();results["voice_back"]="PASS"
except (AssertionError,subprocess.SubprocessError,ET.ParseError) as e:
    results["microphone_record_stop"]="INCONCLUSIVE_OR_FAILED";print("MIC ERROR",str(e));diagnostic()
    print("AUDIO EVENTS",adb("logcat","-d","-t","500","MediaRecorder:I","AudioRecord:I","AudioFlinger:I","*:S")[-5000:])
print("SYSTEM_SMOKE_RESULTS",results)
assert all(results.get(k)=="PASS" for k in ("startup","back","picker","picker_cancel","microphone_permission","microphone_record_stop","voice_back")),results
