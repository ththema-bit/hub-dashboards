#!/usr/bin/env python3
"""Abnahmetest fuer /projects, /widget und die API. Braucht einen laufenden Server mit TEST-DB.

  python3 scripts/verify.py [BASE_URL] [SCREEN_DIR]     (Standard: http://localhost:3300 ../screens)

Teil 1: CRUD ueber die API (Projekt anlegen, Todo anlegen, abhaken, loeschen).
Teil 2: Playwright - Screenshots bei 390px und 1440px, Bedienung im Browser (abhaken, anlegen, loeschen).
"""
import json, sys, os, urllib.request, urllib.error
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3300'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'screens')
os.makedirs(SHOTS, exist_ok=True)
checks = []

def check(name, cond, info=''):
    checks.append((name, bool(cond)))
    print(('  ok   ' if cond else '  FAIL ') + name + (f'  [{info}]' if info and not cond else ''))

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or 'null')
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw.decode(errors='replace')[:200]

def overview():
    return call('GET', '/api/projects/overview')[1]

def find(ov, pid):
    return next((p for p in ov['projects'] if p['id'] == pid), None)

print('== API ==')
st, ov = call('GET', '/api/projects/overview')
check('overview 200 mit projects/unassigned', st == 200 and 'projects' in ov and 'unassigned' in ov, st)
ranks = {'active': 0, 'paused': 1, 'completed': 2, 'archived': 3}
order = [(ranks[p['status']], -p['hot_count']) for p in ov['projects']]
check('Projekte sortiert: aktiv zuerst, dann offene urgent/high', order == sorted(order), order)
pr = {'urgent': 0, 'high': 1, 'medium': 2, 'low': 3}
ok = all([(pr[t['priority']], t['due_date'] or '9999') for t in p['todos']] ==
         sorted((pr[t['priority']], t['due_date'] or '9999') for t in p['todos']) for p in ov['projects'])
check('Todos sortiert: Prioritaet, dann Faelligkeit', ok)
check('archivierte Todos nicht in der Overview', all(t['status'] != 'archived' for p in ov['projects'] for t in p['todos']))
check('Spalten link + sort_order vorhanden (additive Migration)', all('link' in p and 'sort_order' in p for p in ov['projects']))
with_todos = [p for p in ov['projects'] if p['todo_count']]
check('Fortschritt automatisch aus Todos', all(p['progress_auto'] and p['progress_effective'] == round(100 * p['done_count'] / p['todo_count']) for p in with_todos))
without = [p for p in ov['projects'] if not p['todo_count']]
check('Fortschritt ohne Todos = gespeicherter Wert', all(p['progress_effective'] == p['progress'] and not p['progress_auto'] for p in without), [p['name'] for p in without])

st, proj = call('POST', '/api/projects/create', {'name': 'API-Testprojekt', 'description': 'vom Test', 'category': 'tech', 'progress': 30, 'link': 'https://example.org/x'})
check('Projekt anlegen 201', st == 201 and proj.get('id') and proj.get('link') == 'https://example.org/x' and proj.get('status') == 'active', (st, proj))
pid = proj['id']
p = find(overview(), pid)
check('neues Projekt ohne Todos: Fallback-Fortschritt 30', p and p['progress_effective'] == 30 and not p['progress_auto'], p)
st, t1 = call('POST', '/api/todos/create', {'title': 'API-Todo 1', 'priority': 'urgent', 'project_id': pid, 'due_date': '2026-12-24', 'description': 'Beschreibung'})
check('Todo anlegen 201', st == 201 and t1.get('project_id') == pid and t1.get('status') == 'pending', (st, t1))
st, t2 = call('POST', '/api/todos/create', {'title': 'API-Todo 2', 'project_id': pid})
check('zweites Todo (Defaults: medium)', st == 201 and t2.get('priority') == 'medium', (st, t2))
st, _ = call('POST', '/api/todos/create', {'description': 'ohne Titel'})
check('Todo ohne Titel -> 400', st == 400, st)
p = find(overview(), pid)
check('Overview: 2 Todos, 0%, 1 hot', p and p['todo_count'] == 2 and p['progress_effective'] == 0 and p['hot_count'] == 1, p and {k: p[k] for k in ('todo_count', 'progress_effective', 'hot_count')})
st, up = call('PATCH', f"/api/todos/{t1['id']}", {'status': 'done'})
check('Todo abhaken', st == 200 and up.get('status') == 'done' and up.get('completed_at'), (st, up))
p = find(overview(), pid)
check('Overview: Fortschritt 50%, 1 offen/1 erledigt', p and p['progress_effective'] == 50 and p['open_count'] == 1 and p['done_count'] == 1, p and p['progress_effective'])
st, up = call('PATCH', f"/api/todos/{t2['id']}", {'status': 'in_progress', 'priority': 'high'})
check('Status + Prioritaet aendern', st == 200 and up.get('status') == 'in_progress' and up.get('priority') == 'high', (st, up))
st, up = call('PATCH', f"/api/projects/{pid}", {'name': 'API-Testprojekt 2', 'status': 'paused', 'sort_order': 5, 'link': '/srv/projects/example'})
check('Projekt bearbeiten', st == 200 and up.get('status') == 'paused' and up.get('sort_order') == 5 and up.get('link') == '/srv/projects/example', (st, up))
st, d = call('DELETE', f"/api/todos/{t1['id']}")
check('Todo loeschen', st == 200 and d.get('deleted') is True, (st, d))
st, _ = call('GET', f"/api/todos/{t1['id']}")
check('geloeschtes Todo -> 404', st == 404, st)
st, d = call('DELETE', f"/api/projects/{pid}")
check('Projekt mit Todo loeschen', st == 200 and d.get('deleted') is True, (st, d))
ov = overview()
check('Todo des geloeschten Projekts liegt in "Ohne Projekt"', find(ov, pid) is None and any(t['id'] == t2['id'] for t in ov['unassigned']))
call('DELETE', f"/api/todos/{t2['id']}")
for path in ['/api/overview', '/api/projects', '/api/todos', '/api/todos?status=pending', '/api/projects?status=active', '/api/health']:
    st, body = call('GET', path)
    check(f'bestehender Endpoint {path} 200', st == 200, (st, body))
st, lst = call('GET', '/api/projects')
check('/api/projects weiter mit todo_count/done_count', all('todo_count' in x and 'done_count' in x for x in lst))

print('== Browser ==')
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width, height, tag in [(390, 844, '390'), (1440, 900, '1440')]:
        ctx = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2 if width < 500 else 1,
                                  has_touch=width < 500, is_mobile=width < 500)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(BASE + '/projects', wait_until='networkidle')
        page.wait_for_selector('[data-project-id]')
        page.wait_for_timeout(500)
        page.screenshot(path=f'{SHOTS}/projects-{tag}.png', full_page=True)
        check(f'[{tag}] /projects: kein horizontales Scrollen', page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
        nav = page.locator('header nav, body > div > nav').all_inner_texts()
        check(f'[{tag}] Navigation ohne "Todos", mit "Projects"', all('todos' not in n.lower() for n in nav) and any('projects' in n.lower() for n in nav), nav)
        check(f'[{tag}] Gruppe "Ohne Projekt" sichtbar', page.locator('[data-project-id="none"]').count() == 1)
        names = page.locator('[data-project-id] .pj-name').all_inner_texts()
        check(f'[{tag}] aktive Projekte stehen oben', names[:1] == ['Jobsuche'], names)

        # ein Todo aufklappen (Beschreibung + Inline-Aktionen)
        first = page.locator('.pj-todo').first
        first.locator('.pj-main').click()
        expect(first.locator('.pj-detail')).to_be_visible()
        page.wait_for_timeout(300)
        page.screenshot(path=f'{SHOTS}/projects-{tag}-todo-offen.png', full_page=True)
        first.locator('.pj-main').click()

        page.goto(BASE + '/todos', wait_until='networkidle')
        check(f'[{tag}] /todos leitet auf /projects', page.url.rstrip('/').endswith('/projects'), page.url)

        page.goto(BASE + '/widget', wait_until='networkidle')
        page.wait_for_selector('.wg-proj')
        page.wait_for_timeout(400)
        page.screenshot(path=f'{SHOTS}/widget-{tag}.png', full_page=True)
        check(f'[{tag}] /widget ohne Layout-Navigation', page.locator('nav').count() == 0 and page.locator('header.glass').count() == 0)
        check(f'[{tag}] /widget: max. 3 Todos je Projekt', all(page.locator('.wg-proj').nth(i).locator('.wg-todo').count() <= 3 for i in range(page.locator('.wg-proj').count())))
        link = page.locator('.wg-foot a')
        check(f'[{tag}] /widget: Link "im Dashboard öffnen" -> /projects, _blank', link.get_attribute('href') == '/projects' and link.get_attribute('target') == '_blank')
        check(f'[{tag}] /widget: kein horizontales Scrollen', page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
        page.goto(BASE + '/widget?compact=1', wait_until='networkidle')
        page.wait_for_selector('.wg-proj')
        check(f'[{tag}] /widget?compact=1 ohne Todos', page.locator('.wg-todo').count() == 0 and page.locator('.wg-proj').count() > 0)
        page.screenshot(path=f'{SHOTS}/widget-{tag}-compact.png', full_page=True)
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_timeout(500)
        check(f'[{tag}] Home lädt (Überschrift da)', page.locator('h1').count() >= 1)
        page.screenshot(path=f'{SHOTS}/home-{tag}.png', full_page=True)
        noise = ('favicon', 'Failed to load resource')
        real = [e for e in errors if not any(n in e for n in noise)]
        check(f'[{tag}] keine JS-Fehler', not real, real[:3])
        ctx.close()

    # Widget in der Zielgroesse eines kleinen Desktop-Fensters
    ctx = browser.new_context(viewport={'width': 360, 'height': 640})
    page = ctx.new_page()
    page.goto(BASE + '/widget', wait_until='networkidle')
    page.wait_for_selector('.wg-proj')
    page.wait_for_timeout(400)
    page.screenshot(path=f'{SHOTS}/widget-360x640.png')

    # Abhaken im Widget -> landet in der DB
    row = page.locator('.wg-todo').first
    tid = row.get_attribute('data-todo-id')
    row.locator('.pj-check').click()
    page.wait_for_timeout(1500)
    st, t = call('GET', f'/api/todos/{tid}')
    check('Widget: Abhaken speichert status=done', t.get('status') == 'done', t)
    check('Widget: abgehaktes Todo verschwindet aus der Liste', page.locator(f'.wg-todo[data-todo-id="{tid}"]').count() == 0)
    call('PATCH', f'/api/todos/{tid}', {'status': 'pending'})
    ctx.close()

    # Bedienung auf /projects am Handy: Projekt anlegen, Todo anlegen, abhaken, Status/Prio aendern, loeschen
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    page = ctx.new_page()
    page.goto(BASE + '/projects', wait_until='networkidle')
    page.get_by_role('button', name='Projekt', exact=True).click()
    page.get_by_label('Name').fill('UI-Testprojekt')
    page.get_by_label('Beschreibung').fill('im Browser angelegt')
    page.get_by_role('button', name='Speichern').click()
    card = page.locator('[data-project-id]', has=page.locator('.pj-name', has_text='UI-Testprojekt'))
    expect(card).to_have_count(1)
    check('UI: Projekt angelegt und aufgeklappt', card.get_by_label('Neues Todo').count() == 1)
    card.get_by_label('Neues Todo').fill('UI-Todo A')
    card.get_by_label('Todo anlegen').click()
    expect(card.locator('.pj-todo')).to_have_count(1)
    card.get_by_label('Neues Todo').fill('UI-Todo B')
    card.get_by_text('+ Beschreibung').click()
    card.locator('.pj-add').get_by_label('Beschreibung').fill('mit Details')
    card.locator('.pj-add').get_by_label('Priorität').select_option('urgent')
    card.locator('.pj-add').get_by_label('Fällig').fill('2026-12-31')
    card.get_by_label('Todo anlegen').click()
    expect(card.locator('.pj-todo')).to_have_count(2)
    check('UI: dringendes Todo steht oben', card.locator('.pj-todo .pj-title').first.inner_text() == 'UI-Todo B')
    uid = int(card.get_attribute('data-project-id'))
    p = find(overview(), uid)
    b = next(t for t in p['todos'] if t['title'] == 'UI-Todo B')
    check('UI: Todo mit Details gespeichert', b['priority'] == 'urgent' and b['due_date'] == '2026-12-31' and b['description'] == 'mit Details', b)

    # abhaken: bei "Erledigte zeigen = aus" verschwindet es, Zaehler/Fortschritt 50%
    card.locator('.pj-todo', has_text='UI-Todo B').locator('.pj-check').click()
    expect(card.locator('.pj-todo')).to_have_count(1)
    expect(card.get_by_role('progressbar')).to_have_attribute('aria-valuenow', '50')
    check('UI: abgehakt -> status=done in der DB', call('GET', f"/api/todos/{b['id']}")[1]['status'] == 'done')
    page.get_by_role('switch', name='Erledigte zeigen').click()
    expect(card.locator('.pj-todo')).to_have_count(2)
    check('UI: "Erledigte zeigen" blendet erledigtes Todo ein', card.locator('.pj-todo[data-done="true"]').count() == 1)

    # Status + Prioritaet inline aendern
    a = card.locator('.pj-todo', has_text='UI-Todo A')
    a.locator('.pj-main').click()
    a.get_by_label('Status').select_option('in_progress')
    page.wait_for_timeout(400)
    a = card.locator('.pj-todo', has_text='UI-Todo A')
    a.get_by_label('Priorität').select_option('high')
    page.wait_for_timeout(400)
    ta = next(t for t in find(overview(), uid)['todos'] if t['title'] == 'UI-Todo A')
    check('UI: Status und Priorität geändert', ta['status'] == 'in_progress' and ta['priority'] == 'high', ta)
    page.screenshot(path=f'{SHOTS}/projects-390-bedienung.png', full_page=True)

    # loeschen mit Bestaetigung
    a = card.locator('.pj-todo', has_text='UI-Todo A')
    a.get_by_role('button', name='Löschen', exact=True).click()
    check('UI: Löschen fragt nach', call('GET', f"/api/todos/{ta['id']}")[0] == 200 and a.get_by_text('Todo wirklich löschen?').count() == 1)
    a.get_by_role('button', name='Ja, löschen').click()
    expect(card.locator('.pj-todo')).to_have_count(1)
    check('UI: Todo gelöscht', call('GET', f"/api/todos/{ta['id']}")[0] == 404)

    # Suche ueber Todo-Titel + Statusfilter
    page.get_by_placeholder('Projekte und Todos durchsuchen…').fill('Lebenslauf')
    page.wait_for_timeout(600)
    shown = page.locator('[data-project-id] .pj-name').all_inner_texts()
    check('UI: Suche findet Projekt über Todo-Titel', shown == ['Jobsuche'], shown)
    page.get_by_placeholder('Projekte und Todos durchsuchen…').fill('')
    page.locator('button[aria-pressed]', has_text='Pausiert').click()
    page.wait_for_timeout(300)
    shown = page.locator('[data-project-id]:not([data-project-id="none"]) .pj-name').all_inner_texts()
    check('UI: Filter "Pausiert"', shown == ['Aion 2'], shown)
    page.locator('button[aria-pressed]', has_text='Alle').click()

    # Projekt bearbeiten + loeschen
    card = page.locator(f'[data-project-id="{uid}"]')
    card.get_by_label('Projekt UI-Testprojekt bearbeiten').click()
    card.get_by_label('Status').select_option('paused')
    card.get_by_role('button', name='Speichern').click()
    page.wait_for_timeout(500)
    check('UI: Projekt bearbeitet (pausiert)', find(overview(), uid)['status'] == 'paused')
    card = page.locator(f'[data-project-id="{uid}"]')
    card.get_by_label('Projekt UI-Testprojekt bearbeiten').click()
    card.get_by_role('button', name='Projekt löschen').click()
    card.get_by_role('button', name='Ja, löschen').click()
    expect(page.locator(f'[data-project-id="{uid}"]')).to_have_count(0)
    ov = overview()
    check('UI: Projekt gelöscht, Todo in "Ohne Projekt"', find(ov, uid) is None and any(t['id'] == b['id'] for t in ov['unassigned']))
    call('DELETE', f"/api/todos/{b['id']}")
    ctx.close()
    browser.close()

failed = [n for n, ok in checks if not ok]
print(f'\n{len(checks) - len(failed)}/{len(checks)} Checks ok')
if failed:
    print('FEHLGESCHLAGEN:\n  ' + '\n  '.join(failed))
    sys.exit(1)
