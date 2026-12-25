#!/usr/bin/env python3
"""WhoScored olay verisini soccerdata ile çekip Taktik Alan Çizici "Otomatik kodlama" bölümünün okuyacağı CSV'ye yazar.

Kurulum:   Python 3.10-3.14 (önerilen 3.13) + pip install soccerdata==2026.43.0  (venv adımları README'de)
Kullanım:  python tools/whoscored_export.py --league "ENG-Premier League" --season 2026 --team "Hull" --out hull_olaylar.csv
           python tools/whoscored_export.py --league "ENG-Premier League" --season 2026 --match 1821234 --out mac.csv

Lig ve sezon (soccerdata kaynağından doğrulandı):
- Hazır ligler: ENG-Premier League, ESP-La Liga, FRA-Ligue 1, GER-Bundesliga, ITA-Serie A, INT-World Cup, INT-European Championship, INT-Women's World Cup.
  ENG-Championship hazır DEĞİL (ayrı lig tanımı gerekir).
- Sezon: "2026", "2026-27", "26-27" ve "2627" hepsi 2026-27 sezonudur; "2025" 2025-26'dır.

Notlar:
- soccerdata, WhoScored sayfalarını Selenium/Chrome ile okur; WhoScored yapısı değişirse ya da erişimi kısıtlarsa çalışmayabilir
  (proje kendisi "her zaman çalışacağını bekleme" diyor). Lig adı için: python -c "import soccerdata as sd; print(sd.WhoScored.available_leagues())"
- WhoScored kullanım şartları içeriğin izinsiz kopyalanmasını yasaklar. Kişisel analiz için kendi sorumluluğunda kullan, veriyi paylaşma ya da yayınlama.
- Betik proxy/Tor kullanmaz. soccerdata 2026.43.0 kendi başına görünür Chrome açar ve CAPTCHA çıkarsa çözmeyi dener (kütüphane davranışı); IP engelinde durur, betik engel aşmaya çalışmaz. Önbellek ~/soccerdata altında tutulur, aynı maç tekrar çekilmez.
"""
import argparse, sys

MIN_SD = (2026, 43)
NULL_CACHE_MSG = ("WhoScored lig listesi (allRegions) sayfadan okunamadı; soccerdata bunu boş önbelleğe (tiers.json) yazmış olabilir.\n"
                  "Önce ~/soccerdata/data/WhoScored klasöründeki tiers.json dosyasını sil ve tekrar dene. Yine olmazsa WhoScored sayfa yapısını değiştirmiş ya da botu engelliyor olabilir:\n"
                  "bu durumda maç sayfasını tarayıcıda açıp 'Farklı kaydet → yalnızca HTML' ile kaydet ve uygulamada Otomatik kodlama bölümüne yükle (betik gerekmez).")

def check_env() -> int:
    """Desteklenmeyen Python ya da eski soccerdata'da, yanlış kurulum önerisi yerine nedeni söyler."""
    v = sys.version_info
    if not ((3, 10) <= (v.major, v.minor) < (3, 15)):
        print(f"Python {v.major}.{v.minor} desteklenmiyor: soccerdata 2026.43.0 Python 3.10-3.14 ister. Python 3.13 kur, sonra:\n"
              "  py -3.13 -m venv .venv\n  .venv\\Scripts\\activate\n  pip install soccerdata==2026.43.0", file=sys.stderr)
        return 2
    try:
        from importlib.metadata import version, PackageNotFoundError
        raw = version("soccerdata")
    except Exception:
        print("soccerdata yüklü değil. Kur: pip install soccerdata==2026.43.0\n(Kurulum pandas derlemeye çalışıp hata verirse Python sürümün desteklenmiyordur; README'deki venv adımlarına bak.)", file=sys.stderr); return 2
    try:
        cur = tuple(int(x) for x in raw.split(".")[:2])
    except ValueError:
        cur = MIN_SD
    if cur < MIN_SD:
        print(f"soccerdata {raw} çok eski (en az 2026.43 gerekir; eski sürümlerde WhoScored okuyucusu bozuk). Python 3.10-3.14 ile: pip install -U soccerdata==2026.43.0", file=sys.stderr); return 2
    return 0

def main() -> int:
    rc = check_env()
    if rc: return rc
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--league", required=True); ap.add_argument("--season", required=True)
    ap.add_argument("--team", help="schedule içinde bu takımın maçları (ad kısmi eşleşir)")
    ap.add_argument("--match", type=int, action="append", help="WhoScored maç kimliği (birden çok verilebilir)")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    import soccerdata as sd
    avail = sd.WhoScored.available_leagues()
    if a.league not in avail:
        print(f'"{a.league}" tanımlı değil. Kullanılabilir ligler: {", ".join(avail)}', file=sys.stderr); return 2
    try:
        ws = sd.WhoScored(leagues=a.league, seasons=a.season)
    except Exception as e:  # geçersiz sezon biçimi vb.
        print(f'Sezon "{a.season}" anlaşılamadı ({e}). Örnek: 2026 ya da 2026-27', file=sys.stderr); return 2
    ids = a.match
    if not ids:
        try:
            sch = ws.read_schedule().reset_index()
        except TypeError:
            print(NULL_CACHE_MSG, file=sys.stderr); return 3
        m = sch
        if a.team:
            m = sch[sch["home_team"].str.contains(a.team, case=False, na=False) | sch["away_team"].str.contains(a.team, case=False, na=False)]
        if m.empty:
            names = sorted(set(sch["home_team"].dropna()) | set(sch["away_team"].dropna()))
            print(f'"{a.team}" ile eşleşen maç yok. Bu lig/sezondaki takımlar: {", ".join(names)}', file=sys.stderr); return 1
        if len(m) > 1:   # birden çok maç: hepsini indirmek yerine listele, kullanıcı seçsin
            print(f"{len(m)} maç bulundu. İstediğini --match <kimlik> ile ver:", file=sys.stderr)
            for _, r in m.sort_values("date").iterrows():
                print(f'  {r["game_id"]}  {str(r["date"])[:10]}  {r["home_team"]} - {r["away_team"]}', file=sys.stderr)
            return 1
        ids = [int(m["game_id"].iloc[0])]
    try:
        ev = ws.read_events(match_id=ids, output_fmt="events").reset_index()
    except TypeError:
        print(NULL_CACHE_MSG, file=sys.stderr); return 3
    cols = [c for c in ["game", "period", "minute", "second", "type", "outcome_type", "team", "player", "x", "y", "end_x", "end_y"] if c in ev.columns]
    ev[cols].to_csv(a.out, index=False, encoding="utf-8-sig")
    print(f"{len(ev)} olay yazıldı: {a.out}", file=sys.stderr); return 0

if __name__ == "__main__":
    raise SystemExit(main())
