"""Times one render: wall seconds, the peak memory of its whole process tree (every Chrome, ffmpeg and worker it starts),
and the machine's load when it began. Prints one JSON line."""
import json, os, subprocess, sys, time
def tree_rss(root):
    out = subprocess.run(["ps", "-A", "-o", "pid=,ppid=,rss="], capture_output=True, text=True).stdout.split("\n")
    kids, rss = {}, {}
    for line in out:
        if line.strip():
            pid, ppid, r = map(int, line.split()); kids.setdefault(ppid, []).append(pid); rss[pid] = r
    seen, stack, total = set(), [root], 0
    while stack:
        p = stack.pop()
        if p in seen: continue
        seen.add(p); total += rss.get(p, 0); stack += kids.get(p, [])
    return total * 1024
label, cwd, cmd = sys.argv[1], sys.argv[2], sys.argv[3:]
load = os.getloadavg()[0]
t0 = time.time(); proc = subprocess.Popen(["nice", "-n", "10", *cmd], cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
peak = 0
while proc.poll() is None:
    peak = max(peak, tree_rss(proc.pid)); time.sleep(0.1)
print(json.dumps({"label": label, "seconds": round(time.time() - t0, 2), "peakMB": round(peak / 2**20), "load": round(load, 1), "ok": proc.returncode == 0}), flush=True)
