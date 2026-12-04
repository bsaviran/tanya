import json, urllib.request, urllib.parse, sys, os, time
out = sys.argv[1]
refs = []
LA="Tanya, Part I; Likkutei Amarim"
refs.append(("la_title", LA+", Title Page"))
refs.append(("la_approb", LA+", Approbation"))
refs.append(("la_hakdama", LA+", Compiler's Foreword"))
for i in range(1,54): refs.append((f"la_{i}", f"{LA} {i}"))
SH="Tanya, Part II; Shaar HaYichud VehaEmunah"
refs.append(("sh_chinuch", SH+", Chinukh Katan"))
for i in range(1,13): refs.append((f"sh_{i}", f"{SH} {i}"))
for i in range(1,13): refs.append((f"it_{i}", f"Tanya, Part III; Iggeret HaTeshuvah {i}"))
for i in range(1,33): refs.append((f"ik_{i}", f"Tanya, Part IV; Iggeret HaKodesh {i}"))
for i in range(1,10): refs.append((f"ka_{i}", f"Tanya, Part V; Kuntres Acharon {i}"))
res = {}
for key, ref in refs:
    url = "https://www.sefaria.org/api/v3/texts/" + urllib.parse.quote(ref.replace(" ","_")) + "?version=hebrew"
    for attempt in range(3):
        try:
            import subprocess; d = json.loads(subprocess.run(["curl","-sf",url],capture_output=True,check=True).stdout); break
        except Exception as e:
            print("retry", key, e); time.sleep(2)
    v = d["versions"][0]
    res[key] = {"ref": ref, "he": d.get("heRef"), "text": v["text"]}
    print(key, d.get("heRef"), len(v["text"]) if isinstance(v["text"], list) else "str")
json.dump(res, open(out,"w"), ensure_ascii=False)
