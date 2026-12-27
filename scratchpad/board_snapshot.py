"""Copies the direction board into git.

   The board is a live page and the place of truth. This writes what it says now to two files:
     docs/BOARD.md          to read, and for an agent that cannot open the board
     docs/board_items.json  every row as it is, to put the board back if it is ever lost

   1. Claude saves the board's rows to a file: db_list, collection `items`, limit 1000, as_file true.
   2. python scratchpad/board_snapshot.py <that file> [the folder to write to, docs by default]

   Never edit the two files by hand: change the board, then run this again."""
import datetime, json, os, sys

WHO = {'decide': 'the owner decides', 'do': 'the owner does', 'phone': 'the owner checks on the phone', 'build': 'Claude builds'}
TOLD = {'next': 'TAKE IT NEXT', 'hold': 'DO NOT START', 'ask': 'ASK ME FIRST'}

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    out = os.path.join(root, sys.argv[2] if len(sys.argv) > 2 else 'docs')
    rows = []
    for line in open(sys.argv[1], encoding='utf-8'):
        if line.strip():
            r = json.loads(line); rows.append(dict(r['data'], id=r['id']))
    rows.sort(key=lambda r: (r.get('o', 1e9), str(r.get('t', ''))))

    is_open = lambda r: r.get('s') not in ('done', 'drop')
    tray = [r for r in rows if r.get('new') and is_open(r)]
    live = [r for r in rows if is_open(r) and not r.get('new')]
    groups = [
        ('Going on now', [r for r in live if r.get('s') == 'doing'], True),
        ('What comes next, in this order', [r for r in live if r.get('s') == 'todo' and r.get('i') != 'hold'], True),
        ('Do not start', [r for r in live if r.get('s') == 'todo' and r.get('i') == 'hold'], False),
        ('Waiting', [r for r in live if r.get('s') == 'wait'], False),
        ('New from Claude, not placed by the owner yet', tray, False),
        ('Done', [r for r in rows if r.get('s') == 'done'], False),
        ('Discarded', [r for r in rows if r.get('s') == 'drop'], False),
    ]

    def one(r, n):
        bits = [WHO.get(r.get('w'), str(r.get('w', ''))), str(r.get('c', '')), str(r.get('g', ''))]
        if is_open(r) and r.get('i') in TOLD: bits.append(TOLD[r['i']])
        flat = lambda s: ' '.join(str(s).split())
        t = ['%s **%s** (%s) `%s`' % ('%d.' % n if n else '-', flat(r.get('t', '')), ', '.join(b for b in bits if b), r['id'])]
        for label, key in (('', 'd'), ('Waiting for: ', 'on'), ('The owner wrote: ', 'note'), ('Discarded because: ', 'why')):
            if r.get(key): t.append('   - %s%s' % (label, flat(r[key])))
        return '\n'.join(t)

    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    md = ['# The direction board, a copy', '',
          '**Question this answers:** what did the board say when this copy was made? The live board is the place of truth for what is',
          'left, in what order, and what the owner has told Claude about each task. This page is its copy: for git, for an agent that',
          'cannot open the board, and to put the board back if it is lost (`docs/board_items.json` holds every row). **Never edit it by',
          'hand:** change the board, then run `scratchpad/board_snapshot.py`.', '',
          'Copied %s. %d open, %d done, %d discarded.' % (now, len(live) + len(tray), len(groups[5][1]), len(groups[6][1])), '']
    for title, rs, numbered in groups:
        if not rs: continue
        md += ['## ' + title, '']
        md += [one(r, i + 1 if numbered else 0) for i, r in enumerate(rs)]
        md.append('')
    open(os.path.join(out, 'BOARD.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(md))
    body = ',\n'.join(json.dumps(r, ensure_ascii=False, sort_keys=True) for r in rows)
    open(os.path.join(out, 'board_items.json'), 'w', encoding='utf-8', newline='\n').write('[\n' + body + '\n]\n')
    print('Copied %d tasks to %s' % (len(rows), os.path.normpath(out)))

main()
