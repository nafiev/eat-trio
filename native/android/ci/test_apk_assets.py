"""Regression: release AGP adds only a bounded pair of ART profiles."""
import io
import unittest
from hashlib import sha256
from zipfile import ZipFile
from apk_assets import verify_assets, RELEASE_GENERATED

class AssetInventoryTest(unittest.TestCase):
    def setUp(self):
        self.shell = {"assets/index.html": b"<html></html>"}
        self.expected = {n: {"bytes": len(b), "sha256": sha256(b).hexdigest()} for n,b in self.shell.items()}
        self.profiles = {n: magic+b"010\x00" for n,magic in RELEASE_GENERATED.items()}

    def check(self, files, variant):
        b = io.BytesIO()
        with ZipFile(b, "w") as z:
            for n,data in files.items():
                z.writestr(n,data)
        b.seek(0)
        with ZipFile(b) as z:
            return verify_assets(z,self.expected,variant)

    def test_debug_exact(self):
        self.assertEqual(self.check(self.shell,"Debug"),0)

    def test_release_known_profiles_only(self):
        self.assertEqual(self.check({**self.shell,**self.profiles},"Release"),2)

    def test_debug_disallows_profiles(self):
        with self.assertRaises(AssertionError):
            self.check({**self.shell,**self.profiles},"Debug")

    def test_release_rejects_unexpected(self):
        with self.assertRaises(AssertionError):
            self.check({**self.shell,**self.profiles,"assets/other":b"unexpected"},"Release")

    def test_release_rejects_missing_or_bad_profile(self):
        with self.assertRaises(AssertionError):
            self.check({**self.shell},"Release")
        bad = {**self.profiles}
        bad["assets/dexopt/baseline.prof"]=b"invalid-profile"
        with self.assertRaises(AssertionError):
            self.check({**self.shell,**bad},"Release")

    def test_release_rejects_changed_shell(self):
        with self.assertRaises(AssertionError):
            self.check({**self.shell,**self.profiles,"assets/index.html":b"modified"},"Release")

if __name__=="__main__":
    unittest.main()
