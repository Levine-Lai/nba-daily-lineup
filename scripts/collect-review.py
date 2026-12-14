"""Preserve forecasts before lock; collect public final boxes and censored HOT5.

Never reconstruct past predictions with today's prices or team statistics.
Published history preserves the journal between stateless Actions runs.
"""
import concurrent.futures
import json
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'data'
PUBLISHED = 'https://levine-lai.github.io/nba-daily-lineup/data/'
NBA = 'https://nbabao5.top/api/nba/'
FIELDS = ['id', 'name', 'englishName', 'team', 'position', 'energy', 'expected',
          'sd', 'average', 'eligible', 'predictedOwnership', 'availability',
          'projectedMinutes', 'minutes', 'headshot', 'status', 'factors', 'trends', 'rotation', 'injuryOpportunity']

def read(url):
    req = urllib.request.Request(url, headers={
        'User-Agent': 'Mozilla/5.0 (compatible; PersonalNBAStaticDashboard/1.0)',
        'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.load(response)

def stamp(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))

def compact(model, published_at, provenance):
    if not model.get('deadline') or not model.get('meta', {}).get('fetchedAt'):
        return None
    lock = stamp(model['deadline'])
    if stamp(published_at) >= lock or stamp(model['meta']['fetchedAt']) >= lock:
        return None
    # Post-slate logs must never enter a historical forecast archive.
    if any((g.get('dateCN') or g.get('date', '')) >= model['date']
           for p in model['rows'] for g in p.get('logs', [])):
        return None
    policy = model['meta'].get('recommendationMode') or ('survival' if model.get('survival', {}).get('lineup') else 'balanced')
    recommended = {'rank': model.get('ranking', {}).get('lineup'), 'survival': model.get('survival', {}).get('lineup')}.get(policy)
    return {'date': model['date'], 'deadline': model['deadline'],
            'fetchedAt': model['meta']['fetchedAt'], 'publishedAt': published_at,
            'provenance': provenance, 'version': model['meta'].get('forecast', {}).get('version', 1),
            'games': [{k: g[k] for k in ['id', 'home', 'away', 'utc']} for g in model['games']],
            'policy': policy, 'lineup': recommended or model['lineup'],
            'meanLineup': model['lineup'], 'trendConfig': model['meta'].get('trends'),
            'rows': [{k: p.get(k) for k in FIELDS} for p in model['rows']]}

def main():
    now = datetime.now(timezone.utc)
    errors = []
    path = OUT / 'review-history.json'
    history = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'forecasts': {}, 'results': {}}
    def merge(candidate):
        if not candidate:
            return
        date = candidate['date']
        previous = history['forecasts'].get(date)
        if not previous or stamp(candidate['publishedAt']) > stamp(previous['publishedAt']):
            history['forecasts'][date] = candidate
    try:
        published = read(PUBLISHED + 'review-history.json')
        for candidate in published.get('forecasts', {}).values():
            merge(candidate)
        for date, result in published.get('results', {}).items():
            previous = history['results'].get(date)
            if not previous or result['fetchedAt'] > previous['fetchedAt']:
                history['results'][date] = result
    except Exception as exc:
        # A missing journal is expected on the first deployment.
        if not isinstance(exc, urllib.error.HTTPError) or exc.code != 404:
            errors.append('历史归档读取失败: ' + str(exc))
    # Existing committed files have independently auditable pre-lock provenance.
    for file in sorted(OUT.glob('20??-??-??.json')):
        model = json.loads(file.read_text(encoding='utf-8'))
        if stamp(model['deadline']) > now:
            published_at, provenance = now.isoformat(), '本次赛前构建'
        else:
            published_at = subprocess.run(
                ['git', 'log', '-1', '--format=%cI', '--', str(file.relative_to(ROOT))],
                cwd=ROOT, capture_output=True, text=True).stdout.strip()
            if not published_at:
                continue
            provenance = 'Git赛前留存快照'
        merge(compact(model, published_at, provenance))
    # The last deployed forecasts may be closer to lock than the committed seed.
    try:
        manifest = read(PUBLISHED + 'manifest.json')
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            models = list(pool.map(lambda d: read(PUBLISHED + d + '.json'), manifest['dates']))
        for model in models:
            merge(compact(model, manifest['generatedAt'], '已发布赛前快照'))
    except Exception as exc:
        errors.append('最近预测读取失败: ' + str(exc))
    try:
        schedule = read(NBA + 'schedule')
        final_ids = {g['id'] for g in schedule['games'] if g['status'] == 3}
        # Never mark a slate final merely because its date has passed.
        completed = [f for f in history['forecasts'].values()
                     if all(g['id'] in final_ids for g in f['games'])]
    except Exception as exc:
        completed = []
        errors.append('完赛状态读取失败: ' + str(exc))
    def result(forecast):
        date = forecast['date']
        previous = history['results'].get(date)
        age = (now.date() - datetime.fromisoformat(date).date()).days
        if previous and age > 7:
            return date, previous
        try:
            ids = ','.join(g['id'] for g in forecast['games'])
            box, heat = read(NBA + 'live?gameIds=' + ids), read(NBA + 'heat?date=' + date)
            if not all(g.get('status') == 3 for g in box['games']) or {g['id'] for g in box['games']} != {g['id'] for g in forecast['games']}:
                raise ValueError('赛程与完赛数据不一致')
            if heat.get('dateKey') != date:
                raise ValueError('持有率日期不一致')
            return date, {**(previous or {}), 'fetchedAt': datetime.now(timezone.utc).isoformat(), 'box': box,
                          'heat': heat, 'ranking': None, 'rankingReason': '排行榜接口需要登录；未取得参赛者完整阵容或分数'}
        except Exception as exc:
            errors.append(date + ': ' + str(exc))
            return date, previous
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for date, outcome in pool.map(result, completed):
            if outcome:
                history['results'][date] = outcome
    # A box may omit some inactive players. Zero is justified only when the
    # complete current-season appearance log is verified against gamesPlayed.
    # Missing/partial logs remain unknown, never silently converted to DNP.
    try:
        current = read(NBA + 'players')
        players = {p['id']: p for p in current['players']}
        gaps = {}
        for date, outcome in history['results'].items():
            for p in history['forecasts'][date]['rows']:
                if p['id'] not in outcome['box']['players'] and p['id'] not in outcome.get('supplemental', {}):
                    gaps.setdefault(p['id'], []).append(date)
        def appearance(ident):
            try:
                data = read(NBA + 'player-log?id=' + ident + '&recent=100')
                regular = list({g['id']: g for g in data.get('recent', []) if g.get('seasonLabel') == current['statsSeason'] and g.get('seasonType') == 'regular'}.values())
                gp = players.get(ident, {}).get('gamesPlayed')
                complete = data.get('found') and data.get('seasonLabel') == current['statsSeason'] and gp is not None and len(regular) >= gp
                for date in gaps[ident]:
                    game = next((g for g in regular if (g.get('dateCN') or g.get('date')) == date), None)
                    if game:
                        value = {'stats': {**game, 'minutes': float(game['min']) * 60}, 'evidence': '逐场技术统计', 'sourceAt': data.get('generatedAt')}
                    elif complete and current['statsSeason'][:4] + '-07-01' <= date < str(int(current['statsSeason'][:4]) + 1) + '-07-01':
                        value = {'stats': {'points': 0, 'rebounds': 0, 'assists': 0, 'steals': 0, 'blocks': 0, 'turnovers': 0, 'minutes': 0}, 'evidence': '完整本季出场记录无当日比赛', 'sourceAt': data.get('generatedAt'), 'regularLogs': len(regular), 'gamesPlayed': gp}
                    else:
                        continue
                    history['results'][date].setdefault('supplemental', {})[ident] = value
            except Exception as exc:
                errors.append('逐场核验 ' + ident + ': ' + str(exc))
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(appearance, gaps))
    except Exception as exc:
        errors.append('出场记录补核失败: ' + str(exc))
    history.update(schemaVersion=1, attemptedAt=now.isoformat(), errors=errors)
    OUT.mkdir(exist_ok=True)
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(history, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(path)
    print(json.dumps({'forecasts': len(history['forecasts']), 'results': len(history['results']), 'errors': errors}, ensure_ascii=True))

if __name__ == '__main__':
    main()
