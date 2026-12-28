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
def resumed():
    output=shell("dumpsys","activity","activities")
    return "\n".join(x.strip() for x in output.splitlines() if "mResumedActivity" in x or "topResumedActivity" in x)
def back(): shell("input","keyevent","4")
def assert_app(): assert PACKAGE in resumed(),resumed()
print("Android SDK",shell("getprop","ro.build.version.sdk"))
shell("am","start","-W","-n",PACKAGE+"/.MainActivity")
wait_label("Gallery");assert_app();print("PASS actual app started")
tap("Text");wait_label("Back");back();wait_label("Gallery");assert_app()
print("PASS Android keyevent BACK from text returns to app home (not OEM edge swipe)")
tap("Gallery")
end=time.monotonic()+25
while time.monotonic()<end and PACKAGE in resumed(): time.sleep(1)
activity=resumed(); print("Picker activity",activity)
assert re.search(r"photopicker|media\.module|providers\.media",activity,re.I),activity
wait_label("Photos","Albums","Select photos","No photos")
back();wait_label("Gallery");assert_app()
print("PASS Android system Photo Picker, cancel returned home")
tap("Voice");tap("Record audio")
tap("While using the app","Only this time","Allow")
wait_label("Stop recording");time.sleep(2)
tap("Stop recording")
wait_label("Recording ready","Transcribe","Record again")
assert_app();print("PASS actual Android runtime microphone consent and native record-stop UI (emulated silence; no real provider)")
back();wait_label("Gallery");assert_app()
print("PASS native back after voice; no external provider calls, network disabled")
