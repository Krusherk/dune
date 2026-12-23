#!/usr/bin/env python3
"""Submit CoverPool (BSC testnet, chain 97) for Sourcify verification.

No API key needed. Reads the Hardhat build-info standard JSON input and
POSTs it to Sourcify v2, then polls the verification job and re-checks
the contract match. Run from anywhere: python3 scripts/verify-sourcify.py
"""
import glob
import json
import os
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ADDRESS = "0x505c12C3140202C8B9362a22C7D19eDF604aa05c"
CREATION_TX = "0x8c4933cfd4f09e28242c35cdbbf4d85b041ca43bc065d99a1cb4fdb2854bd718"


def call(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def main():
    # Pick the build-info whose CoverPool source matches the file on disk
    # (older build-infos for previous versions also live here).
    disk = open(os.path.join(ROOT, "contracts/CoverPool.sol")).read()
    build_info = None
    for p in glob.glob(os.path.join(ROOT, "artifacts/build-info/*.json")):
        if p.endswith(".output.json"):
            continue
        srcs = json.load(open(p))["input"]["sources"]
        for k, v in srcs.items():
            if k.endswith("CoverPool.sol") and v.get("content") == disk:
                build_info = p
    assert build_info, "no build-info matches contracts/CoverPool.sol"
    info = json.load(open(build_info))
    status, body = call(
        f"https://sourcify.dev/server/v2/verify/97/{ADDRESS}",
        {
            "stdJsonInput": info["input"],
            "compilerVersion": info["solcLongVersion"],
            "contractIdentifier": "project/contracts/CoverPool.sol:CoverPool",
            "creationTransactionHash": CREATION_TX,
        },
    )
    print("submit:", status, json.dumps(body)[:500])
    vid = body.get("verificationId")
    if vid:
        for _ in range(30):
            time.sleep(10)
            status, job = call(f"https://sourcify.dev/server/v2/verify/{vid}")
            print("job:", status, json.dumps(job)[:500])
            if job.get("isJobCompleted"):
                break
    status, contract = call(
        f"https://sourcify.dev/server/v2/contract/97/{ADDRESS}"
    )
    print("contract:", status, json.dumps(contract)[:500])


if __name__ == "__main__":
    main()
