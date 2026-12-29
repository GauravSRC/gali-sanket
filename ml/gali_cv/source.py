"""Fetch only the country member from the original Figshare ZIP64 if S3 is unavailable."""
import hashlib, time, zipfile, io, shutil, json
from pathlib import Path
import requests
from datetime import datetime, timezone

FIG = "https://ndownloader.figshare.com/files/38030910"
AWS = "https://bigdatacup.s3.ap-northeast-1.amazonaws.com/2022/CRDDC2022/RDD2022/Country_Specific_Data_CRDDC2022/RDD2022_{}.zip"
def sha(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest() if hasattr(hashlib,'file_digest') else hashlib.sha256(f.read()).hexdigest()

def fetch(url, output, extent=None):
    for attempt in range(3):
        try:
            headers = {"Range":f"bytes={extent[0]}-{extent[1]}"} if extent else {}
            with requests.get(url,headers=headers,timeout=(12,90),stream=True) as response:
                response.raise_for_status()
                if extent and (response.status_code != 206 or not response.headers["Content-Range"].startswith(headers["Range"].replace("="," ")+"/")):
                    raise ValueError("Range not supported")
                size = 0
                for part in response.iter_content(1024*512):
                    size += len(part)
                    if size>900_000_000: raise ValueError("Unexpected country size")
                    output.write(part)
                if extent and size!=extent[1]-extent[0]+1: raise ValueError("Incomplete range")
                return
        except Exception:
            output.seek(0); output.truncate()
            if attempt==2: raise
            time.sleep(2**attempt)

def country_zip(path,country):
    tmp=path.with_suffix(".part")
    url=AWS.format(country)
    try:
        with tmp.open("wb") as f: fetch(url,f)
        if not zipfile.is_zipfile(tmp): raise ValueError("Invalid archive")
    except Exception as exc:
        print("Primary unavailable",type(exc).__name__,"using Figshare v1 country range")
        url=FIG
        # Figshare v1 has seven stored nested ZIPs. Check local header, CRC and size.
        start,length,crc={"India":(0x2451ce68,0x1f64f199,0xf186f6f8),"Czech":(0x14fe8217,0x0f534c22,0xabcF66aa)}[country]
        header=io.BytesIO()
        fetch(url,header,(start,start+46))
        if header.getvalue()[30:]!=f"RDD2022/{country}.zip".encode(): raise ValueError("Figshare v1 changed")
        import zlib
        check=0
        with tmp.open("wb") as f:
            for pos in range(0,length,16*1024**2):
                buf=io.BytesIO()
                fetch(url,buf,(start+47+pos,start+46+min(length,pos+16*1024**2)))
                check=zlib.crc32(buf.getbuffer(),check)
                f.write(buf.getbuffer())
        if check!=crc: raise ValueError("Country CRC mismatch")
    with zipfile.ZipFile(tmp) as z:
        if z.testzip(): raise ValueError("Corrupt country archive")
    tmp.replace(path)
    return url

def acquire(root, attached, country="India"):
    root,attached=Path(root),Path(attached)
    root.mkdir(exist_ok=True,parents=True)
    target=root/country
    record=root/(country+".json")
    if record.exists() and target.exists(): return target,json.loads(record.read_text())
    if shutil.disk_usage(root).free<3_000_000_000: raise RuntimeError("Free 3 GB first")
    src=attached if attached.is_file() else next((p for p in attached.rglob("*.zip") if p.stem.lower() in [country.lower(),"rdd2022_"+country.lower()]),None)
    if src is None:
        local=next((p.parent for p in attached.rglob("train") if country.lower() in str(p).lower() and (p/"images").exists()),None)
        if local: return local,{"url":"attached extracted","country":country,"identity":"see split hashes"}
    url="attached"
    if not src:
        src=root/("RDD2022_"+country+".zip")
        try:
            if not src.exists(): url=country_zip(src,country)
            else: url="cached"
        except Exception as exc: raise RuntimeError(f"Attach RDD2022_{country}.zip or {country}.zip from Figshare 21431547 v1 and retry") from exc
    with zipfile.ZipFile(src) as z:
        if sum(i.file_size for i in z.infolist())>3_000_000_000: raise ValueError("Over extraction limit")
        for i in z.infolist():
            dst=(target/i.filename).resolve()
            if not dst.is_relative_to(target.resolve()) or ":" in i.filename: raise ValueError("Unsafe archive path")
            if dst.suffix.lower() in (".jpg",".jpeg",".xml") and "train" in dst.parts:
                dst.parent.mkdir(exist_ok=True,parents=True)
                with z.open(i) as f,dst.open("wb") as out: shutil.copyfileobj(f,out)
    info=dict(country=country,url=url,bytes=src.stat().st_size,sha256=sha(src),at=datetime.now(timezone.utc).isoformat())
    record.write_text(json.dumps(info))
    return target,info
