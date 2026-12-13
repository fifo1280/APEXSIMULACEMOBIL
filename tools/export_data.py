"""Export GTFS -> compact JSON pro mobilni HTML verzi. Spust: python tools/export_data.py <gtfs_dir> <audio_dir>"""
import sys, os, json, shutil, datetime as dt
sys.path.insert(0, os.environ.get("APEXSIM", "/home/claude/apex-sim"))
from apexsim.gtfs import Gtfs, norm
g = Gtfs(sys.argv[1]); out = os.path.join(os.path.dirname(__file__), "..", "data")
snames, sidx, szone = [], {}, []
def S(st):
    k = st["id"]
    if k not in sidx:
        sidx[k] = len(snames); snames.append(st["name"]); szone.append(st["zone"])
    return sidx[k]
lines, heads = [], []
def idx(lst, v):
    if v not in lst: lst.append(v)
    return lst.index(v)
res = {"first": g.first.isoformat(), "last": g.last.isoformat(), "types": {}}
trips, tkey = [], {}
for typ in (1, 2, 3):
    d = g.pick_date(typ)
    du = g.duties(d); dd = {}
    for code, ts in du.items():
        ids = []
        for t in ts:
            if t["id"] not in tkey:
                st = t["stops"]; row = [idx(lines, t["line"]), idx(heads, t["headsign"]), int(t["rt"] or 3),
                    [S(x) for x in st], [x["arr"] for x in st], [x["dep"] for x in st]]
                # delta-kodovani casu
                a, p = row[4], 0
                row[4] = [a[0]] + [a[i]-a[i-1] for i in range(1, len(a))]
                row[5] = [row[5][i]-a[i] for i in range(len(a))]
                tkey[t["id"]] = len(trips); trips.append(row)
            ids.append(tkey[t["id"]])
        dd[code] = ids
    res["types"][typ] = {"date": d.isoformat(), "duties": dd}
from apexsim.stext import SPECIAL, stop_codes
res.update(special=SPECIAL, stcodes=stop_codes(g), stops=snames, zones=szone, lines=lines, heads=heads, trips=trips)
json.dump(res, open(os.path.join(out, "data.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print(len(trips), "spoju", len(snames), "zastavek", os.path.getsize(os.path.join(out, "data.json"))//1024, "kB")
# audio
ad = sys.argv[2]; man = json.load(open(os.path.join(ad, "manifest.json")))
os.makedirs(os.path.join(out, "audio"), exist_ok=True)
for m in man: shutil.copy(os.path.join(ad, m["file"]), os.path.join(out, "audio", m["file"]))
json.dump([[m["kind"], m["key"], m["file"]] for m in man], open(os.path.join(out, "audio.json"), "w"), separators=(",", ":"))

# predpocitane prirazeni nahravek: nazev zastavky -> {druh: soubor}
from apexsim.audio import Announcer
A = Announcer(local=False)
FB = {"PZ": ("PZK", "CUR"), "PZK": ("PZ", "CUR"), "KZ": ("CUR",), "CUR": ()}
names = set(snames) | {"Fügnerova Přestup na NAD", "Fügnerova Přestup na tramvaj"}
am = {}
for n in sorted(names):
    r = {}
    for k in FB:
        it = A.find(k, n)
        if not it:
            for alt in FB[k]:
                it = A.find(alt, n)
                if it: break
        if it: r[k] = it["file"]
    if r: am[n] = r
json.dump(am, open(os.path.join(out, "audio.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print(len(am), "zastavek s nahravkou")
