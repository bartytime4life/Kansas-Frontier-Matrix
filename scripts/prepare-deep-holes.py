#!/usr/bin/env python3
"""Packs what the Drill needs below the water wells: oil and gas holes with the names of the rock they met, where the
water stood in the water wells, and mines and quarries. Run by hand when a newer copy is wanted:

  python3 -I scripts/prepare-deep-holes.py <folder for the downloads> public/data/field-lab

It needs numpy and reads three public sources, none of which asks for a key:
  Kansas Geological Survey  ks_wells.zip, ks_tops.zip, wwc5_wells.zip, and the Quarries and Mines layer
  Kansas Department of Health and Environment  outlines of old underground coal mines

Left out on purpose: names of people, leases, companies and mines, well names, exact mine places. A mine keeps a place
rounded to a hundredth of a degree, about half a mile, so the page can say how far it is but never lead anyone to it.
"""
import collections, csv, datetime, gzip, hashlib, io, json, math, pathlib, re, sys, urllib.parse, urllib.request, zipfile
import numpy as np

KGS = 'https://www.kgs.ku.edu/PRS/Ora_Archive/'
WELLS = 'https://services2.arcgis.com/ZOdjAzAQ2B0f85zi/arcgis/rest/services/Oil_and_Gas_Wells/FeatureServer/0'
QUARRIES = 'https://services2.arcgis.com/ZOdjAzAQ2B0f85zi/arcgis/rest/services/Quarries_and_Mines/FeatureServer/0'
OUTLINES = 'https://maps.kdhe.ks.gov/kdhe_doe/rest/services/BER/Mining_viewer_public/MapServer/3'
BOX = (-102.1, 36.95, -94.55, 40.05)
FEET = 3.28084
KINDS = ['oil', 'gas', 'oil and gas', 'dry', 'injection', 'other', 'coal gas']
STATUS = {'OIL': 0, 'GAS': 1, 'O&G': 2, 'D&A': 3, 'EOR': 4, 'SWD': 4, 'INJ': 4, 'CBM': 6}
# Holes that were not drilled for oil or gas: they are in the same file, and the Drill leaves them out.
OTHER_WORK = re.compile(r'CATH|WATER|OBS|MONITOR|COREHOLE|GSW|CLASS|STG', re.I)
NEVER = re.compile(r'Intent to Drill|Cancelled', re.I)
# The one hole known to go far past its neighbours: the 1984 test of the deep rift under Washington County.
REAL_AND_DEEP = {'15-201-20003'}

# Rock names worth knowing, from the top of Kansas to the bottom. The words for each are in app/field-lab/rock-names.ts.
NAMES = [(key, re.compile(pattern, re.I)) for key, pattern in [
    ('niobrara', r'(niobrara( chalk)?|fort hays( limestone)?)( formation| member)?'),
    ('greenhorn', r'greenhorn( limestone)?( formation)?'),
    ('dakota', r'dakota( sandstone| sand)?( formation)?'),
    ('blaine', r'blaine( anhydrite| gypsum)?( formation)?'),
    ('cedar', r'cedar hills?( sandstone| sand)?( formation)?'),
    ('stone', r'stone corral( anhydrite| dolomite)?( formation)?|anhydrite( \(anh\))?|cimm?[ae]rr?on anhydrite'),
    ('salt', r'hutch(inson)? salt( member)?'),
    ('chase', r'chase( group)?'),
    ('council', r'council grove( group)?'),
    ('wabaunsee', r'wabaunsee( group)?'),
    ('topeka', r'topeka( limestone)?( formation)?'),
    ('heebner', r'heebner([ _]shale)?( member)?'),
    ('lansing', r'lansing( group| lime| limestone)?|lansing ?- ?kansas city( supergroup| group)?|lkc'),
    ('marmaton', r'marmaton( group)?'),
    ('cherokee', r'cherokee([ _]group| shale| sh)?'),
    ('morrow', r'morrow(an)?( stage| shale)?'),
    ('mississippian', r'miss|mississippi|mississippian( system| limestone| chert| dolomite| lime)?|miss (lm|ch|lime|chert)'),
    ('chattanooga', r'(chattanooga|woodford|kinderhook(ian)?)( shale| sh| stage)?( formation)?'),
    ('viola', r'viola( limestone| lime| dolomite)?( formation)?'),
    ('simpson', r'simpson( group)?'),
    ('arbuckle', r'arbuckle( group| dolomite| lime)?'),
    ('reagan', r'(lamotte \()?reagan\)?( sandstone| sand| sd)?( formation)?'),
    ('basement', r'precambrian( system| granite)?|granite'),
]]
COAL = re.compile(r'(.+?) coal( bed)?$', re.I)


def fetch(folder, name, url):
    path = folder / name
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'kfm-data-pack'}), timeout=600) as answer:
            path.write_bytes(answer.read())
    raw = path.read_bytes()
    return raw, hashlib.sha256(raw).hexdigest()


def table(raw):
    archive = zipfile.ZipFile(io.BytesIO(raw)); [item] = archive.infolist()
    return csv.DictReader(io.TextIOWrapper(archive.open(item), 'latin-1')), datetime.date(*item.date_time[:3]).isoformat()


def number(text):
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def year_of(text):
    found = re.fullmatch(r'\d\d-[A-Z]{3}-(\d{4})', (text or '').strip(), re.I)
    return int(found[1]) if found and 1860 <= int(found[1]) <= datetime.date.today().year else 0


def fold(lon, lat):
    x, y = (lon + 98.3) / 4, (lat - 38.5) / 1.5
    return np.stack([x ** i * y ** j for i in range(5) for j in range(5 - i)], -1)


def datum_shift(pairs):
    """The state's oil and gas places are on the 1927 map grid. Its water well file gives every place on both grids, so
    the move between them is learned from those pairs: a smooth curve that is right to well under ten feet."""
    pairs = np.array(pairs); move = pairs[:, 2:] - pairs[:, :2]; good = (abs(move[:, 0]) < 1e-3) & (abs(move[:, 1]) < 3e-4) & (move[:, 0] != 0)
    basis = fold(pairs[good, 0], pairs[good, 1]); curve = np.linalg.lstsq(basis, move[good], rcond=None)[0]
    left = np.percentile(abs(basis @ curve - move[good]), 99, axis=0)
    return curve, {'pairs': int(good.sum()), 'offByAtMostFeetIn99Of100': round(float(max(left[0] * 288000, left[1] * 364000)), 1)}


def pack(path, data):
    raw = json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode(); packed = gzip.compress(raw, 9, mtime=0)
    path.write_bytes(packed)
    return hashlib.sha256(packed).hexdigest()[:12], len(packed)


def query(folder, name, layer, **more):
    rows, start = [], 0
    while True:
        ask = {'where': '1=1', 'f': 'json', 'resultOffset': start, 'resultRecordCount': 2000, **more}
        raw, _ = fetch(folder, f'{name}-{start}.json', f'{layer}/query?{urllib.parse.urlencode(ask)}'); page = json.loads(raw)
        if 'features' not in page:
            raise RuntimeError(f'{name}: {str(page)[:200]}')
        rows += page['features']; start += 2000
        if len(page['features']) < 2000:
            return rows


def water_levels(raw, out, tiles):
    """Where the water stood on the day the driller measured it, for the water wells the Drill can reach."""
    rows, date = table(raw); level, pairs, count = {}, [], collections.Counter()
    for row in rows:
        four = [number(row[key]) for key in ('LONGITUDE', 'LATITUDE', 'NAD83_LONGITUDE', 'NAD83_LATITUDE')]
        if None not in four:
            pairs.append(four)
        stood, deep = number(row['STATIC_DEPTH']), number(row['WELL_DEPTH'])
        if stood is None: count['no level written'] += 1
        elif round(stood, 1) <= 0: count['zero or above ground, left out'] += 1
        elif deep is None or stood >= deep: count['below the bottom of the well, left out'] += 1
        else: level[row['WELL_ID'].strip()] = round(stood, 1)
    out.mkdir(parents=True, exist_ok=True); listed = []
    for tile in tiles:
        records = json.loads(gzip.decompress(pathlib.Path(f"public/data/subsurface/{tile['id']}.json.gz").read_bytes()))
        held = {item['id']: level[item['id'][5:]] for item in records if item['id'].startswith('wwc5-') and item['intervals'] and item['id'][5:] in level}
        logs = sum(1 for item in records if item['id'].startswith('wwc5-') and item['intervals']); count['logs'] += logs; count['logs with a level'] += len(held)
        if held:
            print_, size = pack(out / f"{tile['id']}.json.gz", held); listed.append([tile['id'], len(held), print_]); count['bytes'] += size
    return pairs, listed, date, dict(count)


def deep_holes(folder, out, wells_raw, tops_raw, curve):
    count, holes = collections.Counter(), {}
    flat = {str(item['attributes']['KID']) for item in query(folder, 'sideways', WELLS, where="CHK_HORIZONTAL=1", outFields='KID', returnGeometry='false', orderByFields='OBJECTID')}
    rows, wells_date = table(wells_raw)
    for row in rows:
        count['records'] += 1; status = row['STATUS'].strip(); code = status.split('-P&A')[0] if status != 'D&A' else status; depth = number(row['DEPTH'])
        lon, lat = number(row['LONGITUDE']), number(row['LATITUDE']); year = year_of(row['COMPLETION']) or year_of(row['SPUD'])
        if not depth or depth <= 0: count['no depth'] += 1; continue
        if code in ('LOC', 'INTENT') or 'ABD LOC' in status or (NEVER.search(row['STATUS2']) and not year): count['planned, never drilled as far as the record says'] += 1; continue
        if code.startswith('OTHER') and OTHER_WORK.search(status): count['drilled for something else'] += 1; continue
        if row['KID'] in flat or re.search(r'(\d|[- ])HC?\b', row['WELL'].strip()): count['turns sideways, so its length is not its depth'] += 1; continue
        if lon is None or lat is None or not (BOX[0] < lon < BOX[2] and BOX[1] < lat < BOX[3]): count['no place in Kansas'] += 1; continue
        plugged = 'P&A' in status or status == 'D&A' and bool(row['PLUGGING'].strip()) or 'plugged' in row['STATUS2'].lower()
        holes[row['KID']] = dict(lon=lon, lat=lat, year=year, depth=round(depth), kind=STATUS.get(code, 5), plugged=int(plugged), code=status, api=row['API_NUMBER'][:12], tops={})
    where = lambda hole: (math.floor(hole['lon'] * 2), math.floor(hole['lat'] * 2)); near = collections.defaultdict(list)
    for hole in holes.values(): near[where(hole)].append(hole['depth'])
    # A depth far past every neighbour is a slip of the pen: the hard old rock under everything is much higher there.
    most = {square: np.percentile(depths, 99.5) * 1.35 + 100 for square, depths in near.items()}
    for key in [key for key, hole in holes.items() if hole['depth'] > most[where(hole)] and hole['api'] not in REAL_AND_DEEP]:
        count['depth far past every neighbour, likely a slip'] += 1; del holes[key]

    rows, tops_date = table(tops_raw); picks = collections.Counter()
    for row in rows:
        picks['names in the file'] += 1; hole = holes.get(row['KID'])
        if not hole: continue
        name = re.sub(r'\s+', ' ', row['FORMATION']).strip(); top, base = number(row['TOP']), number(row['BASE'])
        key = next((i for i, (_, pattern) in enumerate(NAMES) if pattern.fullmatch(name)), None); seam = COAL.fullmatch(name) if key is None else None
        if key is None and not seam: continue
        if top is None or top < 0 or top >= hole['depth']: picks['below the bottom of the hole, left out'] += 1; continue
        base = base if base and top < base <= hole['depth'] + 1 else 0
        if seam and not (round(base, 1) > round(top, 1) and base - top <= 15): picks['coal without a thickness, left out'] += 1; continue
        when = row['UPDATED'].strip(); stamp = datetime.datetime.strptime(when, '%d-%b-%y').toordinal() if re.fullmatch(r'\d\d-[A-Z]{3}-\d\d', when) else 0
        ident = ('coal', round(top)) if seam else key; had = hole['tops'].get(ident); rank = (bool(base), stamp, -top)
        if not had or rank > had[0]: hole['tops'][ident] = (rank, top, base, seam[1].strip().title() if seam else None)
    names, listed = [key for key, _ in NAMES], []; index = {key: i for i, key in enumerate(names)}; squares = collections.defaultdict(list)
    for key, hole in holes.items():
        rows_ = sorted((top, i, base, seam) for i, (_, top, base, seam) in hole['tops'].items() if not seam); order = [i for _, i, _, _ in rows_]
        # The rocks lie in one order everywhere. A record that breaks it by more than a neighbour has a wrong number in it.
        if any(a > b + 1 for a, b in zip(order, order[1:])): picks['holes whose names are out of order, shown without names'] += 1; tops = []
        else:
            tops = [(round(top, 1), i, round(base, 1) if round(base, 1) > round(top, 1) else 0) for top, i, base, _ in rows_]
            for _, top, base, seam in (item for item in hole['tops'].values() if item[3]):
                if f'coal:{seam}' not in index: index[f'coal:{seam}'] = len(names); names.append(f'coal:{seam}')
                tops.append((round(top, 1), index[f'coal:{seam}'], round(base, 1)))
        hole['tops'] = [part for item in sorted(tops) for part in (item[1], item[0], item[2])]; picks['holes with a name'] += bool(tops); picks['holes with three names or more'] += len(tops) > 2; picks['holes with coal'] += any(names[i].startswith('coal') for _, i, _ in tops); picks['names kept'] += len(tops)
        shift = fold(np.array(hole['lon']), np.array(hole['lat'])) @ curve; hole['lon'] += float(shift[0]); hole['lat'] += float(shift[1]); squares[where(hole)].append((int(key), hole))
    out.mkdir(parents=True, exist_ok=True); [old.unlink() for old in out.glob('*.json.gz')]; bytes_ = []
    for (west, south), held in sorted(squares.items()):
        held.sort(key=lambda item: item[0]); codes = sorted({hole['code'] for _, hole in held}); before = 0; rows_ = []
        for key, hole in held:
            rows_.append([key - before, round(hole['lon'] * 1e4), round(hole['lat'] * 1e4), hole['year'], hole['depth'], hole['kind'], hole['plugged'], codes.index(hole['code']), *hole['tops']]); before = key
        name = f'{-west * 5}-{south * 5}'; print_, size = pack(out / f'{name}.json.gz', {'codes': codes, 'rows': rows_}); listed.append([west / 2, south / 2, len(held), print_]); bytes_.append(size)
    count['kept'] = len(holes)
    return names, listed, wells_date, tops_date, dict(count), dict(picks), {'files': len(bytes_), 'bytes': sum(bytes_), 'largest': max(bytes_)}


DUG = [('chat', 'chat'), ('gravel', 'gravel'), ('sand', 'sand and gravel'), ('limestone', 'limestone'), ('ls', 'limestone'), ('gypsum', 'gypsum'), ('coal', 'coal'), ('clay', 'clay'), ('shale', 'shale'), ('ash', 'volcanic ash'), ('chalk', 'chalk'), ('salt', 'salt'), ('zinc', 'zinc'), ('lead', 'lead')]


def dug_words(category, product):
    plain = {'Sand & Gravel': 'sand and gravel', 'Limestone': 'limestone', 'Building Limestone': 'building stone (limestone)', 'Building Sandstone': 'building stone (sandstone)', 'Coal': 'coal', 'Clay/Shale': 'clay and shale', 'Clay': 'clay', 'Sandstone': 'sandstone', 'Volcanic Ash': 'volcanic ash', 'Gypsum': 'gypsum', 'Salt': 'salt', 'Salt Brine': 'salt', 'Dolomite': 'dolomite', 'Lead': 'lead'}
    return plain.get(category or '') or next((words for key, words in DUG if key in (product or '').lower()), 'not recorded')


def outline(rings):
    """One old mine as a shape in feet around its own middle, corners closer than 40 feet together dropped."""
    west, east = min(x for ring in rings for x, _ in ring), max(x for ring in rings for x, _ in ring); south, north = min(y for ring in rings for _, y in ring), max(y for ring in rings for _, y in ring)
    lon, lat = (west + east) / 2, (south + north) / 2; across = 364000 * math.cos(math.radians(lat)); shapes = []

    def thin(points, near):
        if len(points) < 3: return points
        (ax, ay), (bx, by) = points[0], points[-1]; long = math.hypot(bx - ax, by - ay) or 1e-9
        off = [abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long if long > 1e-6 else math.hypot(x - ax, y - ay) for x, y in points[1:-1]]; far = max(range(len(off)), key=off.__getitem__)
        return thin(points[:far + 2], near)[:-1] + thin(points[far + 1:], near) if off[far] > near else [points[0], points[-1]]
    for ring in rings:
        points = [((x - lon) * across, (lat - y) * 364000) for x, y in ring]; half = max(range(len(points)), key=lambda i: math.dist(points[i], points[0])); points = thin(points[:half + 1], 40)[:-1] + thin(points[half:], 40)
        if len(points) > 3: shapes.append([round(part / 10) for point in points[:-1] for part in point])
    acres = abs(sum(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:])) for ring in rings)) / 2 * across * 364000 / 43560
    return lon, lat, shapes, acres


def mines(folder, out):
    count, dug, marks = collections.Counter(), [], []
    fields = 'PRODUCT_CATEGORY,PRODUCT,QUARRY_TYPE,STATUS,LATITUDE,LONGITUDE,UPDATE_DATE'
    for item in query(folder, 'quarries', QUARRIES, outFields=fields, returnGeometry='false', orderByFields='OBJECTID'):
        row = item['attributes']; count['pits and mines'] += 1; words = dug_words(row['PRODUCT_CATEGORY'], row['PRODUCT'])
        if not row['LONGITUDE'] or not (BOX[0] < row['LONGITUDE'] < BOX[2] and BOX[1] < row['LATITUDE'] < BOX[3]): count['no place in Kansas'] += 1; continue
        if words not in dug: dug.append(words)
        kind = row['QUARRY_TYPE'] or ''; under = 1 if kind in ('Underground', 'Subsurface') else 2 if kind == 'Solution Mine' else 3 if 'Dredge' in kind else 0; count[f'underground {under}'] += 1
        marks.append([round(row['LONGITUDE'] * 100), round(row['LATITUDE'] * 100), dug.index(words), under, {'Active': 1, 'Abandoned': 2}.get(row['STATUS'], 0)])
    shapes = []
    for item in query(folder, 'outlines', OUTLINES, outFields='OBJECTID', outSR='4326', geometryPrecision=6, orderByFields='OBJECTID'):
        lon, lat, rings, acres = outline(item['geometry']['rings']); count['outlines'] += 1
        if rings: shapes.append([round(lon * 100), round(lat * 100), round(acres), *rings])
    marks.sort(); shapes.sort(key=lambda item: item[:3])
    updated = json.loads(fetch(folder, 'quarries-layer.json', f'{QUARRIES}?f=json')[0])['editingInfo']['dataLastEditDate']
    print_, size = pack(out / 'mines.json.gz', {'dug': dug, 'marks': marks, 'outlines': shapes})
    return {'print': print_, 'bytes': size, 'count': dict(count), 'quarriesDate': datetime.datetime.fromtimestamp(updated / 1000, datetime.timezone.utc).date().isoformat()}


def main():
    folder, target = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); folder.mkdir(parents=True, exist_ok=True); deep = target / 'deep'; copied = datetime.date.today().isoformat()
    (wells, wells_hash), (tops, tops_hash), (water, water_hash) = (fetch(folder, f'{name}.zip', f'{KGS}{name}.zip') for name in ('ks_wells', 'ks_tops', 'wwc5_wells'))
    tiles = json.loads(pathlib.Path('public/data/subsurface/manifest.json').read_text())['tiles']
    pairs, levels, water_date, water_count = water_levels(water, deep / 'water', tiles); curve, fit = datum_shift(pairs)
    names, squares, wells_date, tops_date, count, picks, sizes = deep_holes(folder, deep / 'holes', wells, tops, curve); mined = mines(folder, deep)
    index = {'edition': wells_date, 'names': names, 'squares': squares, 'water': levels, 'mines': mined['print']}
    (deep / 'index.json').write_text(json.dumps(index, separators=(',', ':'), ensure_ascii=False))
    about = {
        'copied': copied, 'madeBy': 'scripts/prepare-deep-holes.py', 'indexSha256': hashlib.sha256((deep / 'index.json').read_bytes()).hexdigest(),
        'sources': [
            {'title': 'KGS oil and gas wells', 'url': f'{KGS}ks_wells.zip', 'page': 'https://www.kgs.ku.edu/PRS/petroDB.html', 'date': wells_date, 'sha256': wells_hash, 'count': count},
            {'title': 'KGS rock layer tops', 'url': f'{KGS}ks_tops.zip', 'page': 'https://www.kgs.ku.edu/PRS/petroDB.html', 'date': tops_date, 'sha256': tops_hash, 'count': picks},
            {'title': 'KGS water well records', 'url': f'{KGS}wwc5_wells.zip', 'page': 'https://www.kgs.ku.edu/Magellan/WaterWell/index.html', 'date': water_date, 'sha256': water_hash, 'count': water_count},
            {'title': 'KGS quarries and mines', 'url': QUARRIES, 'date': mined['quarriesDate'], 'count': mined['count']},
            {'title': 'KDHE underground coal mines from before 1977', 'url': OUTLINES, 'date': copied, 'limit': 'The state says it is not complete, only the maps its mining office has.'}],
        'mapGrid': fit, 'holes': sizes, 'minesBytes': mined['bytes']}
    pathlib.Path('app/field-lab/deep.generated.json').write_text(json.dumps(about, indent=1, ensure_ascii=False) + '\n'); print(json.dumps(about, indent=1))


main()
