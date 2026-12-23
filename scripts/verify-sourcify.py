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
ADDRESS = "0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94"
CREATION_TX = "0x411a42cdb158a160d21a4b5fadc60e4de61402fa54f168707cd7bb0db82a3c6b"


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
    build_info = [
        p
        for p in glob.glob(os.path.join(ROOT, "artifacts/build-info/*.json"))
        if not p.endswith(".output.json")
    ][0]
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
