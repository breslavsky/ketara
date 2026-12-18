"""Times one render: wall seconds, the peak memory of its whole process tree (every Chrome, ffmpeg and worker it starts),
and the machine's load when it began. Prints one JSON line.

    python3 measure.py <label> <folder to run in> <command...>
"""
import json
import os
import subprocess
import sys
import time


def tree_rss(root):
    """The resident memory of a process and all its children, in bytes."""
    lines = subprocess.run(["ps", "-A", "-o", "pid=,ppid=,rss="], capture_output=True, text=True).stdout.split("\n")
    kids, rss = {}, {}
    for line in lines:
        if line.strip():
            pid, ppid, kb = map(int, line.split())
            kids.setdefault(ppid, []).append(pid)
            rss[pid] = kb
    seen, stack, total = set(), [root], 0
    while stack:
        pid = stack.pop()
        if pid in seen:
            continue
        seen.add(pid)
        total += rss.get(pid, 0)
        stack += kids.get(pid, [])
    return total * 1024


def main():
    label, cwd, cmd = sys.argv[1], sys.argv[2], sys.argv[3:]
    load = os.getloadavg()[0]
    t0 = time.time()
    proc = subprocess.Popen(["nice", "-n", "10", *cmd], cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    peak = 0
    while proc.poll() is None:
        peak = max(peak, tree_rss(proc.pid))
        time.sleep(0.1)
    print(json.dumps({"label": label, "seconds": round(time.time() - t0, 2), "peakMB": round(peak / 2**20),
                      "load": round(load, 1), "ok": proc.returncode == 0}), flush=True)


if __name__ == "__main__":
    main()
