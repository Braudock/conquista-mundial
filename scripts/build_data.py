#!/usr/bin/env python3
"""Baixa séries públicas e gera public/data/countries.json e adjacency.json.

Uso:
  python3 scripts/build_data.py

Dependências: shapely, pyproj.
"""

from __future__ import annotations

import csv
import json
import urllib.request
from pathlib import Path

from pyproj import Geod
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path("/tmp/conquista-data")
OUT = ROOT / "public" / "data"
ESTIMATES = json.loads((ROOT / "data" / "estimates.json").read_text())

# 193 membros da ONU + Santa Sé + Palestina + Taiwan = 196.
# Kosovo fica de fora desta lista de 196 (listas usuais incluem Taiwan ou Kosovo, não os dois).
# No mapa, o Kosovo é desenhado e jogado como território da Sérvia.
PLAYABLE = [
    "AFG","ALB","DZA","AND","AGO","ATG","ARG","ARM","AUS","AUT","AZE","BHS","BHR","BGD","BRB","BLR",
    "BEL","BLZ","BEN","BTN","BOL","BIH","BWA","BRA","BRN","BGR","BFA","BDI","CPV","KHM","CMR","CAN",
    "CAF","TCD","CHL","CHN","COL","COM","COG","COD","CRI","CIV","HRV","CUB","CYP","CZE","DNK","DJI",
    "DMA","DOM","ECU","EGY","SLV","GNQ","ERI","EST","SWZ","ETH","FJI","FIN","FRA","GAB","GMB","GEO",
    "DEU","GHA","GRC","GRD","GTM","GIN","GNB","GUY","HTI","HND","HUN","ISL","IND","IDN","IRN","IRQ",
    "IRL","ISR","ITA","JAM","JPN","JOR","KAZ","KEN","KIR","PRK","KOR","KWT","KGZ","LAO","LVA","LBN",
    "LSO","LBR","LBY","LIE","LTU","LUX","MDG","MWI","MYS","MDV","MLI","MLT","MHL","MRT","MUS","MEX",
    "FSM","MDA","MCO","MNG","MNE","MAR","MOZ","MMR","NAM","NRU","NPL","NLD","NZL","NIC","NER","NGA",
    "MKD","NOR","OMN","PAK","PLW","PAN","PNG","PRY","PER","PHL","POL","PRT","QAT","ROU","RUS","RWA",
    "KNA","LCA","VCT","WSM","SMR","STP","SAU","SEN","SRB","SYC","SLE","SGP","SVK","SVN","SLB","SOM",
    "ZAF","SSD","ESP","LKA","SDN","SUR","SWE","CHE","SYR","TJK","TZA","THA","TLS","TGO","TON","TTO",
    "TUN","TUR","TKM","TUV","UGA","UKR","ARE","GBR","USA","URY","UZB","VUT","VEN","VNM","YEM","ZMB",
    "ZWE","VAT","PSE","TWN",
]

NAMES_PT = {
    "AFG":"Afeganistão","ALB":"Albânia","DZA":"Argélia","AND":"Andorra","AGO":"Angola","ATG":"Antígua e Barbuda",
    "ARG":"Argentina","ARM":"Armênia","AUS":"Austrália","AUT":"Áustria","AZE":"Azerbaijão","BHS":"Bahamas",
    "BHR":"Bahrein","BGD":"Bangladesh","BRB":"Barbados","BLR":"Belarus","BEL":"Bélgica","BLZ":"Belize",
    "BEN":"Benim","BTN":"Butão","BOL":"Bolívia","BIH":"Bósnia e Herzegovina","BWA":"Botsuana","BRA":"Brasil",
    "BRN":"Brunei","BGR":"Bulgária","BFA":"Burquina Faso","BDI":"Burundi","CPV":"Cabo Verde","KHM":"Camboja",
    "CMR":"Camarões","CAN":"Canadá","CAF":"República Centro-Africana","TCD":"Chade","CHL":"Chile","CHN":"China",
    "COL":"Colômbia","COM":"Comores","COG":"Congo","COD":"República Democrática do Congo","CRI":"Costa Rica",
    "CIV":"Costa do Marfim","HRV":"Croácia","CUB":"Cuba","CYP":"Chipre","CZE":"Tchéquia","DNK":"Dinamarca",
    "DJI":"Djibuti","DMA":"Dominica","DOM":"República Dominicana","ECU":"Equador","EGY":"Egito","SLV":"El Salvador",
    "GNQ":"Guiné Equatorial","ERI":"Eritreia","EST":"Estônia","SWZ":"Essuatíni","ETH":"Etiópia","FJI":"Fiji",
    "FIN":"Finlândia","FRA":"França","GAB":"Gabão","GMB":"Gâmbia","GEO":"Geórgia","DEU":"Alemanha","GHA":"Gana",
    "GRC":"Grécia","GRD":"Granada","GTM":"Guatemala","GIN":"Guiné","GNB":"Guiné-Bissau","GUY":"Guiana",
    "HTI":"Haiti","HND":"Honduras","HUN":"Hungria","ISL":"Islândia","IND":"Índia","IDN":"Indonésia","IRN":"Irã",
    "IRQ":"Iraque","IRL":"Irlanda","ISR":"Israel","ITA":"Itália","JAM":"Jamaica","JPN":"Japão","JOR":"Jordânia",
    "KAZ":"Cazaquistão","KEN":"Quênia","KIR":"Quiribati","PRK":"Coreia do Norte","KOR":"Coreia do Sul",
    "KWT":"Kuwait","KGZ":"Quirguistão","LAO":"Laos","LVA":"Letônia","LBN":"Líbano","LSO":"Lesoto","LBR":"Libéria",
    "LBY":"Líbia","LIE":"Liechtenstein","LTU":"Lituânia","LUX":"Luxemburgo","MDG":"Madagascar","MWI":"Malaui",
    "MYS":"Malásia","MDV":"Maldivas","MLI":"Mali","MLT":"Malta","MHL":"Ilhas Marshall","MRT":"Mauritânia",
    "MUS":"Maurício","MEX":"México","FSM":"Micronésia","MDA":"Moldávia","MCO":"Mônaco","MNG":"Mongólia",
    "MNE":"Montenegro","MAR":"Marrocos","MOZ":"Moçambique","MMR":"Mianmar","NAM":"Namíbia","NRU":"Nauru",
    "NPL":"Nepal","NLD":"Países Baixos","NZL":"Nova Zelândia","NIC":"Nicarágua","NER":"Níger","NGA":"Nigéria",
    "MKD":"Macedônia do Norte","NOR":"Noruega","OMN":"Omã","PAK":"Paquistão","PLW":"Palau","PAN":"Panamá",
    "PNG":"Papua-Nova Guiné","PRY":"Paraguai","PER":"Peru","PHL":"Filipinas","POL":"Polônia","PRT":"Portugal",
    "QAT":"Catar","ROU":"Romênia","RUS":"Rússia","RWA":"Ruanda","KNA":"São Cristóvão e Névis","LCA":"Santa Lúcia",
    "VCT":"São Vicente e Granadinas","WSM":"Samoa","SMR":"San Marino","STP":"São Tomé e Príncipe",
    "SAU":"Arábia Saudita","SEN":"Senegal","SRB":"Sérvia","SYC":"Seicheles","SLE":"Serra Leoa","SGP":"Singapura",
    "SVK":"Eslováquia","SVN":"Eslovênia","SLB":"Ilhas Salomão","SOM":"Somália","ZAF":"África do Sul",
    "SSD":"Sudão do Sul","ESP":"Espanha","LKA":"Sri Lanka","SDN":"Sudão","SUR":"Suriname","SWE":"Suécia",
    "CHE":"Suíça","SYR":"Síria","TJK":"Tajiquistão","TZA":"Tanzânia","THA":"Tailândia","TLS":"Timor-Leste",
    "TGO":"Togo","TON":"Tonga","TTO":"Trinidad e Tobago","TUN":"Tunísia","TUR":"Turquia","TKM":"Turcomenistão",
    "TUV":"Tuvalu","UGA":"Uganda","UKR":"Ucrânia","ARE":"Emirados Árabes Unidos","GBR":"Reino Unido",
    "USA":"Estados Unidos","URY":"Uruguai","UZB":"Uzbequistão","VUT":"Vanuatu","VEN":"Venezuela","VNM":"Vietnã",
    "YEM":"Iêmen","ZMB":"Zâmbia","ZWE":"Zimbábue","VAT":"Vaticano","PSE":"Palestina","TWN":"Taiwan",
}

CONTINENT_PT = {
    "Africa":"África","Asia":"Ásia","Europe":"Europa","North America":"América do Norte",
    "South America":"América do Sul","Oceania":"Oceania","Seven seas (open ocean)":"Oceania",
}

# Territórios do Natural Earth que entram na geometria do soberano jogável.
MERGE_INTO = {
    "KOS": "SRB",  # Kosovo desenhado com a Sérvia na lista de 196
    "SOL": "SOM",
    "CYN": "CYP",
    "SAH": "MAR",  # Saara Ocidental, em grande parte administrado pelo Marrocos
}

GEOD = Geod(ellps="WGS84")
LAND_KM = 3.0
STRAIT_KM = 100.0
SEA_KM = 250.0


def fetch(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return
    print("baixando", url)
    urllib.request.urlretrieve(url, dest)


def latest_wb(path: Path) -> dict:
    payload = json.loads(path.read_text())
    rows = payload[1] or []
    out = {}
    for row in rows:
        if row["value"] is None:
            continue
        iso = row["countryiso3code"]
        year = int(row["date"])
        if iso not in out or year > out[iso]["year"]:
            out[iso] = {"year": year, "value": row["value"]}
    return out


def sipri_latest(path: Path) -> dict:
    out = {}
    with path.open() as handle:
        for row in csv.DictReader(handle):
            if row["measure"] != "current_usd" or not row["value"] or not row["iso3"]:
                continue
            iso = row["iso3"]
            year = int(row["year"])
            if iso not in out or year > out[iso]["year"]:
                out[iso] = {
                    "year": year,
                    "value": float(row["value"]) * 1_000_000,
                    "flag": row["flag"],
                }
    return out


def iso_of(props: dict) -> str | None:
    for key in ("ISO_A3_EH", "ISO_A3", "ADM0_A3"):
        value = props.get(key)
        if value and value != "-99":
            return value
    adm = props.get("ADM0_A3")
    if adm and adm != "-99":
        return adm
    return None


def sovereign_iso(props: dict) -> str | None:
    adm = props.get("ADM0_A3")
    if adm in MERGE_INTO:
        return MERGE_INTO[adm]
    iso = iso_of(props)
    if iso in PLAYABLE:
        return iso
    # Dependências: usa o soberano quando ele está na lista jogável.
    sov_name = props.get("SOVEREIGNT")
    return SOV_NAME_TO_ISO.get(sov_name)


SOV_NAME_TO_ISO: dict[str, str] = {}


def geodesic_km(a, b) -> float:
    _, _, meters = GEOD.inv(a.x, a.y, b.x, b.y)
    return abs(meters) / 1000.0


def min_distance_km(geom_a, geom_b) -> float:
    if geom_a.intersects(geom_b):
        return 0.0
    pa, pb = geom_a, geom_b
    # nearest_points em lon/lat; a distância final é geodésica entre esses pontos.
    from shapely.ops import nearest_points
    na, nb = nearest_points(pa, pb)
    return geodesic_km(na, nb)


def build_geometries(geojson: dict):
    global SOV_NAME_TO_ISO
    buckets: dict[str, list] = {iso: [] for iso in PLAYABLE}
    labels = {}
    meta = {}
    # primeiro passo: nome do soberano -> iso jogável
    for feat in geojson["features"]:
        props = feat["properties"]
        iso = iso_of(props)
        if iso in PLAYABLE:
            SOV_NAME_TO_ISO[props.get("ADMIN")] = iso
            SOV_NAME_TO_ISO[props.get("SOVEREIGNT")] = iso
            SOV_NAME_TO_ISO[props.get("NAME")] = iso
    SOV_NAME_TO_ISO["United States of America"] = "USA"
    SOV_NAME_TO_ISO["United Kingdom"] = "GBR"
    SOV_NAME_TO_ISO["France"] = "FRA"
    SOV_NAME_TO_ISO["Netherlands"] = "NLD"
    SOV_NAME_TO_ISO["Denmark"] = "DNK"
    SOV_NAME_TO_ISO["Australia"] = "AUS"
    SOV_NAME_TO_ISO["New Zealand"] = "NZL"
    SOV_NAME_TO_ISO["China"] = "CHN"
    SOV_NAME_TO_ISO["Finland"] = "FIN"
    SOV_NAME_TO_ISO["Norway"] = "NOR"
    SOV_NAME_TO_ISO["Republic of Serbia"] = "SRB"
    SOV_NAME_TO_ISO["Israel"] = "ISR"

    for feat in geojson["features"]:
        props = feat["properties"]
        if props.get("NAME") == "Antarctica":
            continue
        owner = sovereign_iso(props)
        if owner not in buckets:
            continue
        geom = shape(feat["geometry"])
        if geom.is_empty:
            continue
        if not geom.is_valid:
            geom = geom.buffer(0)
        buckets[owner].append(geom)
        iso = iso_of(props)
        if iso == owner or props.get("ADM0_A3") == owner:
            labels[owner] = (props.get("LABEL_X"), props.get("LABEL_Y"))
            meta[owner] = {
                "isoNumeric": str(props.get("ISO_N3") or "").zfill(3) if props.get("ISO_N3") not in (None, "-99") else None,
                "continent": CONTINENT_PT.get(props.get("CONTINENT"), props.get("CONTINENT") or ""),
                "namePtNe": props.get("NAME_PT"),
            }
    geoms = {}
    for iso, parts in buckets.items():
        if not parts:
            raise SystemExit(f"sem geometria para {iso}")
        geoms[iso] = unary_union(parts)
        if iso not in labels:
            c = geoms[iso].representative_point()
            labels[iso] = (c.x, c.y)
    return geoms, labels, meta


def compute_adjacency(geoms: dict) -> dict:
    ids = list(geoms)
    neighbors = {iso: {} for iso in ids}

    for iso in ids:
        geom = geoms[iso]
        # Todos os pares: o envelope de países com territórios espalhados
        # (Reino Unido, França, EUA) engana uma busca espacial curta.
        best = None
        for other in ids:
            if other == iso:
                continue
            dist = min_distance_km(geom, geoms[other])
            kind = None
            if dist <= LAND_KM:
                kind = "terra"
            elif dist <= STRAIT_KM:
                kind = "mar"
            elif dist <= SEA_KM:
                kind = "mar-ilha"
            if kind:
                prev = neighbors[iso].get(other)
                if prev is None or dist < prev["km"]:
                    neighbors[iso][other] = {"km": round(dist, 1), "kind": kind}
            if best is None or dist < best[0]:
                best = (dist, other)
        if not neighbors[iso] and best:
            neighbors[iso][best[1]] = {"km": round(best[0], 1), "kind": "mais-proximo"}

    # "mar-ilha" só vale se pelo menos um dos dois não tem fronteira terrestre.
    land_ids = {
        iso for iso, nbrs in neighbors.items()
        if any(info["kind"] == "terra" for info in nbrs.values())
    }
    for iso, nbrs in neighbors.items():
        drop = [
            other for other, info in nbrs.items()
            if info["kind"] == "mar-ilha" and iso in land_ids and other in land_ids
        ]
        for other in drop:
            del nbrs[other]
        for other, info in nbrs.items():
            if info["kind"] == "mar-ilha":
                info["kind"] = "mar"

    # simetria
    for iso, nbrs in list(neighbors.items()):
        for other, info in list(nbrs.items()):
            back = neighbors[other].get(iso)
            if back is None or info["km"] < back["km"]:
                neighbors[other][iso] = dict(info)

    # garante vizinho para ilhas isoladas depois da simetria e dos cortes
    for iso in ids:
        if neighbors[iso]:
            continue
        best = None
        for other in ids:
            if other == iso:
                continue
            dist = min_distance_km(geoms[iso], geoms[other])
            if best is None or dist < best[0]:
                best = (dist, other)
        neighbors[iso][best[1]] = {"km": round(best[0], 1), "kind": "mais-proximo"}
        neighbors[best[1]][iso] = neighbors[iso][best[1]]

    serial = {}
    for iso in sorted(neighbors):
        serial[iso] = [
            {"id": other, "km": info["km"], "kind": info["kind"]}
            for other, info in sorted(neighbors[iso].items(), key=lambda item: item[1]["km"])
        ]
    return serial


def pick(series: dict, iso: str):
    return series.get(iso)


def main() -> None:
    if len(PLAYABLE) != 196 or len(set(PLAYABLE)) != 196:
        raise SystemExit(f"lista jogável tem {len(PLAYABLE)} códigos, esperado 196")
    if set(NAMES_PT) != set(PLAYABLE):
        raise SystemExit("nomes em português não batem com a lista jogável")

    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    indicators = {
        "pop": "SP.POP.TOTL",
        "gdp": "NY.GDP.MKTP.CD",
        "area": "AG.SRF.TOTL.K2",
        "forces": "MS.MIL.TOTL.P1",
        "spend": "MS.MIL.XPND.CD",
        "forest": "AG.LND.FRST.ZS",
        "growth": "NY.GDP.MKTP.KD.ZG",
    }
    for code in indicators.values():
        fetch(
            f"https://api.worldbank.org/v2/country/all/indicator/{code}?format=json&per_page=20000&date=2015:2025",
            CACHE / f"wb_{code}.json",
        )
    fetch(
        "https://www.imf.org/external/datamapper/api/v1/NGDPD",
        CACHE / "imf_ngdpd.json",
    )
    fetch(
        "https://datahub.io/core/military-expenditure/_r/-/data/spending-by-country.csv",
        CACHE / "sipri_spending.csv",
    )
    fetch(
        "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson",
        CACHE / "ne_50m_admin_0_countries.geojson",
    )
    fetch(
        "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-10m.json",
        OUT / "world-10m.json",
    )

    wb = {key: latest_wb(CACHE / f"wb_{code}.json") for key, code in indicators.items()}
    sipri = sipri_latest(CACHE / "sipri_spending.csv")
    imf = json.loads((CACHE / "imf_ngdpd.json").read_text())["values"]["NGDPD"]
    geojson = json.loads((CACHE / "ne_50m_admin_0_countries.geojson").read_text())
    geoms, labels, meta = build_geometries(geojson)
    adjacency = compute_adjacency(geoms)

    countries = []
    for iso in PLAYABLE:
        est = ESTIMATES["countries"].get(iso, {})
        forces_fb = ESTIMATES["forcesFallback"].get(iso)

        def from_est(field):
            item = est.get(field)
            return item

        pop = from_est("population")
        if not pop and iso in wb["pop"]:
            pop = {**wb["pop"][iso], "source": "Banco Mundial SP.POP.TOTL", "estimated": False}
        gdp = from_est("gdpUsd")
        if not gdp and iso in wb["gdp"]:
            gdp = {**wb["gdp"][iso], "source": "Banco Mundial NY.GDP.MKTP.CD", "estimated": False}
        if not gdp and iso in imf and "2025" in imf[iso]:
            gdp = {"value": imf[iso]["2025"] * 1e9, "year": 2025, "source": "FMI WEO NGDPD 2025", "estimated": False}
        area = from_est("areaKm2")
        if not area and iso in wb["area"]:
            area = {**wb["area"][iso], "source": "Banco Mundial AG.SRF.TOTL.K2", "estimated": False}
        growth = from_est("gdpGrowth")
        if not growth and iso in wb["growth"]:
            growth = {**wb["growth"][iso], "source": "Banco Mundial NY.GDP.MKTP.KD.ZG", "estimated": False}
        if not growth:
            growth = {"value": 2.5, "year": 2025, "source": "Estimativa: crescimento mediano mundial aproximado, série ausente", "estimated": True}
        forest = from_est("forestPct")
        if not forest and iso in wb["forest"]:
            forest = {**wb["forest"][iso], "source": "Banco Mundial AG.LND.FRST.ZS", "estimated": False}
        if not forest:
            forest = {"value": 15, "year": 2024, "source": "Estimativa: cobertura florestal ausente na série, valor intermediário", "estimated": True}

        forces = None
        if iso in wb["forces"]:
            forces = {**wb["forces"][iso], "source": "Banco Mundial MS.MIL.TOTL.P1 (IISS, via WDI)", "estimated": False}
        elif forces_fb:
            forces = forces_fb
        elif "activeForces" in est:
            forces = est["activeForces"]
        if forces is None:
            raise SystemExit(f"sem efetivo para {iso}")

        spend = None
        if iso in sipri and sipri[iso]["year"] >= 2018:
            spend = {
                "value": sipri[iso]["value"],
                "year": sipri[iso]["year"],
                "source": "SIPRI Military Expenditure Database, US$ correntes",
                "estimated": sipri[iso]["flag"] in ("estimate", "uncertain"),
            }
        elif iso in wb["spend"] and wb["spend"][iso]["year"] >= 2018:
            spend = {**wb["spend"][iso], "source": "Banco Mundial MS.MIL.XPND.CD", "estimated": False}
        elif "militarySpendUsd" in est:
            spend = est["militarySpendUsd"]
        else:
            troops = forces["value"] or 0
            value = troops * 18000 if troops else 150000
            if troops:
                value = max(value, 400000)
            spend = {
                "value": value,
                "year": 2025,
                "source": ESTIMATES["spendFallbackRule"],
                "estimated": True,
            }

        missing = [name for name, item in (("pop", pop), ("gdp", gdp), ("area", area)) if not item]
        if missing:
            raise SystemExit(f"{iso} sem {missing}")

        lon, lat = labels[iso]
        land = [n for n in adjacency[iso] if n["kind"] == "terra"]
        countries.append({
            "id": iso,
            "name": NAMES_PT[iso],
            "nameEn": meta.get(iso, {}).get("namePtNe") and None,
            "continent": meta.get(iso, {}).get("continent") or "",
            "isoNumeric": meta.get(iso, {}).get("isoNumeric"),
            "lon": lon,
            "lat": lat,
            "population": round(pop["value"]),
            "populationYear": pop["year"],
            "populationSource": pop["source"],
            "gdpUsd": round(gdp["value"]),
            "gdpYear": gdp["year"],
            "gdpSource": gdp["source"],
            "gdpEstimated": bool(gdp.get("estimated")),
            "areaKm2": area["value"],
            "areaYear": area["year"],
            "areaSource": area["source"],
            "gdpGrowth": round(float(growth["value"]), 2),
            "gdpGrowthYear": growth["year"],
            "gdpGrowthSource": growth["source"],
            "forestPct": round(float(forest["value"]), 2),
            "forestSource": forest["source"],
            "activeForces": int(forces["value"]),
            "forcesYear": forces["year"],
            "forcesSource": forces["source"],
            "forcesEstimated": bool(forces.get("estimated")),
            "militarySpendUsd": round(spend["value"]),
            "spendYear": spend["year"],
            "spendSource": spend["source"],
            "spendEstimated": bool(spend.get("estimated")),
            "landlockedNeighbors": len(land),
        })
        countries[-1].pop("nameEn")

    # ilha / sem fronteira terrestre
    for country in countries:
        kinds = {n["kind"] for n in adjacency[country["id"]]}
        country["hasLandBorder"] = "terra" in kinds

    payload = {
        "version": 1,
        "generatedFrom": "scripts/build_data.py",
        "roster": {
            "count": 196,
            "rule": "193 membros da ONU + Santa Sé (Vaticano) + Palestina + Taiwan",
            "kosovo": "Kosovo não entra na lista de 196. O polígono do Kosovo é unido à Sérvia no mapa e na adjacência.",
            "westernSahara": "O polígono do Saara Ocidental é unido ao Marrocos.",
            "dependencies": "Dependências e territórios ultramarinos do Natural Earth entram na geometria do Estado soberano, para fronteiras e pintura do mapa.",
        },
        "countries": countries,
    }
    (OUT / "countries.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    (OUT / "adjacency.json").write_text(json.dumps({
        "version": 1,
        "method": {
            "source": "Natural Earth 1:50m admin 0 countries",
            "landKm": LAND_KM,
            "straitKm": STRAIT_KM,
            "seaKm": SEA_KM,
            "distance": "distância geodésica WGS84 entre os pontos mais próximos dos polígonos, após unir dependências ao soberano",
            "land": f"vizinho terrestre se a distância mínima for <= {LAND_KM} km (tolerância da simplificação cartográfica)",
            "sea": f"estreito até {STRAIT_KM} km vale para qualquer país; até {SEA_KM} km vale quando pelo menos um dos dois não tem fronteira terrestre",
            "isolated": "se um país ficar sem vizinho, liga-se ao país geograficamente mais próximo",
            "symmetry": "a relação é simétrica",
        },
        "neighbors": adjacency,
    }, ensure_ascii=False, indent=2) + "\n")

    # índice do mapa: id numérico do world-atlas e nomes sem id
    atlas = json.loads((OUT / "world-10m.json").read_text())
    print("países", len(countries))
    print("brasil vizinhos", adjacency["BRA"])
    print("japão vizinhos", adjacency["JPN"])
    print("vaticano", adjacency["VAT"])
    print("lesoto", adjacency["LSO"])
    print("nova zelandia", adjacency["NZL"])
    isolated = [c["id"] for c in countries if not adjacency[c["id"]]]
    print("isolados", isolated)
    print("atlas features", len(atlas["objects"]["countries"]["geometries"]))


if __name__ == "__main__":
    main()
