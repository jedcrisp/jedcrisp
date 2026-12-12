#!/usr/bin/env python3
"""Publish verified aggregate counters for jedcrisp.com/status using the local gh login."""
import argparse
import fcntl
import json
import re
import subprocess
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

GIST = "gists/df4ec2d6c1e7e45230418bc7454fc129"
FILE = "baseline.json"
REEL = ("views", "likes", "reactions", "shares", "comments")
GROUPS = {
    "facebook-profile": ("facebookProfile", ("followers",)),
    "facebook-page": ("facebookPage", ("followers",)),
    "youtube": ("youtube", ("subscribers", "views")),
    "tiktok": ("tiktok", ("followers", "likes")),
    "soundcloud": ("soundcloud", ("followers",)),
    "soundcloud-plays": ("soundcloudPlays", ("plays",)),
    "spotify": ("spotify", ("followers", "listeners")),
    "soundcloud-lifetime": ("soundcloudLifetime", ("plays",)),
    "spotify-streams": ("spotifyStreams", ("streams",)),
    "suno": ("suno", ("followers", "plays", "likes")),
    "apple-music-plays": ("appleMusicPlays", ("plays",)),
}


def count(value):
    if re.fullmatch(r"(0|[1-9][0-9]{0,13})", value):
        return int(value)
    if re.fullmatch(r"[1-9][0-9]{0,2}(?:\.[0-9]{1,2})?[KMB]", value.upper()):
        return value.upper()
    raise argparse.ArgumentTypeError("Use a whole count or the platform's rounded count such as 1.9K")


VIDEO_GROUPS = {"facebook-music-reels": "facebookMusicReels", "tiktok-videos": "tiktokVideos"}
FEATURED_REEL_ID = "1486032806794457"


def video_count(value):
    video_id, separator, plays = value.partition("=")
    if not separator or not re.fullmatch(r"[0-9]{8,24}", video_id):
        raise argparse.ArgumentTypeError("Provide a video ID and its displayed count as ID=COUNT")
    return video_id, count(plays)


def video_totals(pairs, exclude=None):
    counts = {}
    for video_id, plays in pairs:
        if video_id == exclude:
            continue
        if video_id in counts and counts[video_id] != plays:
            raise ValueError("Conflicting counts for the same video")
        counts[video_id] = plays
    total = 0
    rounded = False
    for plays in counts.values():
        if isinstance(plays, str):
            total += round(float(plays[:-1]) * {"K": 1000, "M": 1000000, "B": 1000000000}[plays[-1]])
            rounded = True
        else:
            total += plays
    return {"views": total, "posts": len(counts), "rounded": int(rounded)}


def timestamp(value):
    try:
        date = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if date.tzinfo is None or date > datetime.now(timezone.utc) + timedelta(minutes=2):
            raise ValueError
        return date.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except ValueError:
        raise argparse.ArgumentTypeError("Use an observed ISO timestamp with its timezone")


def read_feed():
    result = subprocess.run(["gh", "api", GIST], capture_output=True, text=True,
                            check=True, timeout=30)
    gist = json.loads(result.stdout)
    entry = gist["files"][FILE]
    if gist["owner"]["login"].lower() != "jedcrisp" or entry.get("truncated"):
        raise ValueError("Unexpected feed owner or truncated data")
    feed = json.loads(entry["content"])
    if feed["version"] != 1 or not feed["reel"] or not isinstance(feed["accounts"], dict):
        raise ValueError("Unexpected dashboard feed")
    return feed


def update(feed, at, args):
    if args.reel:
        if not all(type(n) is int for n in args.reel):
            raise ValueError("Read exact reel counters from creator insights")
        row = {"at": at, **dict(zip(REEL, args.reel))}
        if row["likes"] > row["reactions"]:
            raise ValueError("Likes cannot exceed total reactions")
        history = {item["at"]: item for item in feed["reel"]}
        if at in history and history[at] != row:
            raise ValueError("A different observation already exists for this time")
        history[at] = row
        cutoff = (datetime.fromisoformat(max(history).replace("Z", "+00:00")) - timedelta(days=30)).isoformat().replace("+00:00", "Z")
        feed["reel"] = [history[t] for t in sorted(history) if t >= cutoff]
    if (args.reel or args.unavailable) and at >= feed["attempt"]["at"]:
        # A retry which lost access cannot invalidate a successful read at the same instant.
        if at > feed["attempt"]["at"] or args.reel:
            feed["attempt"] = {"at": at, "ok": bool(args.reel)}
    for flag, key in VIDEO_GROUPS.items():
        values = getattr(args, flag.replace("-", "_"))
        if values and at >= feed["accounts"].get(key, {}).get("at", ""):
            excluded = FEATURED_REEL_ID if flag == "facebook-music-reels" else None
            feed["accounts"][key] = {"at": at, **video_totals(values, exclude=excluded)}
    for flag, (key, fields) in GROUPS.items():
        values = getattr(args, flag.replace("-", "_"))
        if values is not None and at >= feed["accounts"].get(key, {}).get("at", ""):
            feed["accounts"][key] = {"at": at, **dict(zip(fields, values))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--at", type=timestamp, help="Time the counters were observed (default now)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--reel", nargs=5, type=count, metavar=tuple(s.upper() for s in REEL))
    mode.add_argument("--unavailable", action="store_true", help="Creator insights could not be verified")
    mode.add_argument("--due", action="store_true", help="Show account groups due for an hourly check")
    for flag, (_, fields) in GROUPS.items():
        parser.add_argument("--" + flag, nargs=len(fields), type=count,
                            metavar=tuple(field.upper() for field in fields))
    for flag in VIDEO_GROUPS:
        parser.add_argument("--" + flag, nargs="+", type=video_count, metavar="VIDEO_ID=COUNT")
    args = parser.parse_args()
    group_keys = {flag: key for flag, (key, _) in GROUPS.items()}
    group_keys.update(VIDEO_GROUPS)
    if not (args.due or args.unavailable or args.reel or any(
            getattr(args, f.replace("-", "_")) for f in group_keys)):
        parser.error("Provide a check or an account group")
    now = datetime.now(timezone.utc)
    at = args.at or timestamp(now.isoformat())
    # The existing monitor runs on one Mac. Serialize overlapping retries on that host.
    lock = Path(tempfile.gettempdir()) / "jedcrisp-social-dashboard.lock"
    with lock.open("a") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        feed = read_feed()
        if args.due:
            cutoff = timestamp((now - timedelta(hours=1)).isoformat())
            print(" ".join(flag for flag, key in group_keys.items()
                           if (key != "appleMusicPlays" or key in feed["accounts"])
                           and feed["accounts"].get(key, {}).get("at", "") <= cutoff) or "none")
            return
        original = json.dumps(feed, sort_keys=True)
        update(feed, at, args)
        if json.dumps(feed, sort_keys=True) == original:
            print("Observation already recorded")
            return
        payload = {"files": {FILE: {"content": json.dumps(feed, separators=(",", ":")) + "\n"}}}
        result = subprocess.run(["gh", "api", GIST, "--method", "PATCH", "--input", "-", "--silent"],
                                input=json.dumps(payload), text=True, timeout=45)
        result.check_returncode()
        print("Published dashboard observation", at)


if __name__ == "__main__":
    main()
