"""Strict native APK asset verification, with release-only ART profiles."""
from hashlib import sha256

RELEASE_GENERATED = {
    "assets/dexopt/baseline.prof": b"pro\x00",
    "assets/dexopt/baseline.profm": b"prm\x00",
}

def verify_assets(archive, expected, variant):
    names = [n for n in archive.namelist() if n.startswith("assets/") and not n.endswith("/")]
    actual = set(names)
    assert len(names) == len(actual), "duplicate APK asset paths"
    generated = RELEASE_GENERATED if variant == "Release" else {}
    assert not set(expected).intersection(generated), "generated profile cannot masquerade as shell asset"
    expected_all = set(expected) | set(generated)
    assert actual == expected_all, f"unexpected asset set: missing={expected_all-actual}, extra={actual-expected_all}"
    for name, meta in expected.items():
        data = archive.read(name)
        assert len(data) == meta["bytes"] and sha256(data).hexdigest() == meta["sha256"], name
    for name, magic in generated.items():
        data = archive.read(name)
        assert 8 <= len(data) <= 16 * 1024 * 1024 and data.startswith(magic), f"invalid AGP-generated ART profile: {name}"
    return len(generated)
