#!/usr/bin/env python3
"""WhoScored olay verisini soccerdata ile çekip Taktik Alan Çizici "Otomatik kodlama" bölümünün okuyacağı CSV'ye yazar.

Kurulum:   pip install soccerdata
Kullanım:  python tools/whoscored_export.py --league "ENG-Championship" --season 2025 --team "Hull City" --out hull_olaylar.csv
           python tools/whoscored_export.py --league "ENG-Championship" --season 2025 --match 1821234 --out mac.csv

Notlar:
- soccerdata, WhoScored sayfalarını Selenium/Chrome ile okur; WhoScored yapısı değişirse ya da erişimi kısıtlarsa çalışmayabilir
  (proje kendisi "her zaman çalışacağını bekleme" diyor). Lig adı için: python -c "import soccerdata as sd; print(sd.WhoScored.available_leagues())"
- WhoScored kullanım şartları içeriğin izinsiz kopyalanmasını yasaklar. Kişisel analiz için kendi sorumluluğunda kullan, veriyi paylaşma ya da yayınlama.
- Betik yalnızca soccerdata'nın sağladığı erişimi kullanır; engel aşma ya da hız sınırı atlatma yapmaz. Önbellek ~/soccerdata altında tutulur, aynı maç tekrar çekilmez.
"""
import argparse, sys

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--league", required=True); ap.add_argument("--season", required=True)
    ap.add_argument("--team", help="schedule içinde bu takımın maçları (ad kısmi eşleşir)")
    ap.add_argument("--match", type=int, action="append", help="WhoScored maç kimliği (birden çok verilebilir)")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    try:
        import soccerdata as sd
    except ImportError:
        print("soccerdata yüklü değil: pip install soccerdata", file=sys.stderr); return 2
    ws = sd.WhoScored(leagues=a.league, seasons=a.season)
    ids = a.match
    if not ids:
        sch = ws.read_schedule().reset_index()
        if a.team:
            m = sch[sch["home_team"].str.contains(a.team, case=False, na=False) | sch["away_team"].str.contains(a.team, case=False, na=False)]
        else:
            m = sch
        ids = [int(x) for x in m["game_id"].tolist()]
        print(f"{len(ids)} maç bulundu", file=sys.stderr)
    if not ids:
        print("Maç bulunamadı", file=sys.stderr); return 1
    ev = ws.read_events(match_id=ids, output_fmt="events").reset_index()
    cols = [c for c in ["game", "period", "minute", "second", "type", "outcome_type", "team", "player", "x", "y", "end_x", "end_y"] if c in ev.columns]
    ev[cols].to_csv(a.out, index=False, encoding="utf-8-sig")
    print(f"{len(ev)} olay yazıldı: {a.out}", file=sys.stderr); return 0

if __name__ == "__main__":
    raise SystemExit(main())
