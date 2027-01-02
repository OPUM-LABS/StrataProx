// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What a machine runs that stays on after it was read, so that somebody can find out which port is
 * which: it tells every moment which ports have a link, lets one blink when it is asked to, and
 * listens for the switches that say who they are (LLDP). It sends nothing on those ports, writes to
 * no disk, and ends when StrataProx says so or was not reached for ten minutes.
 *
 * It looks at the ports itself and tells how long ago each one changed: whoever pulls the cable it
 * reports through sees it all the same, once the cable is back.
 *
 * Ends with 10 = switch off, 0 = go on with the installer. For tests, STRATAPROX_SYSNET and
 * STRATAPROX_DIR move the folders.
 */
export const PORTS_SCRIPT = `import hashlib, http.client, json, os, select, socket, ssl, struct, subprocess, sys, time
HERE = os.environ.get('STRATAPROX_DIR', '/strataprox')
NET = os.environ.get('STRATAPROX_SYSNET', '/sys/class/net')
EVERY = float(os.environ.get('STRATAPROX_EVERY', '1.5'))
GIVE_UP = 600
c = json.load(open(os.path.join(HERE, 'config.json')))
context = ssl.create_default_context()
context.check_hostname = False
context.verify_mode = ssl.CERT_NONE

def value(card, name):
    try:
        with open(os.path.join(NET, card, name)) as f:
            return f.read().strip()
    except OSError:
        return ''

def number(card, name):
    v = value(card, name)
    return int(v) if v.isdigit() else None

cards = sorted(n for n in os.listdir(NET)
               if os.path.exists(os.path.join(NET, n, 'device')) and not os.path.exists(os.path.join(NET, n, 'wireless')))

def quiet(*command):
    try:
        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        return None

# One that is switched off tells nothing of its cable.
for card in cards:
    p = quiet('ip', 'link', 'set', card, 'up')
    if p: p.wait()

def listen(card):
    try:
        s = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x88cc))
        s.bind((card, 0x88cc))
        # The address the switches send to: 01:80:c2:00:00:0e.
        s.setsockopt(263, 1, struct.pack('iHH8s', socket.if_nametoindex(card), 0, 6, bytes.fromhex('0180c200000e')))
        return s
    except (OSError, AttributeError):
        return None

ears = {s: card for card in cards for s in [listen(card)] if s}

def plain(data):
    return ''.join(x for x in data.decode('utf-8', 'replace') if x.isprintable())[:64].strip()

def neighbour(frame):
    name = about = port = ''
    i = 14
    while i + 2 <= len(frame):
        head = struct.unpack('!H', frame[i:i + 2])[0]
        kind, data = head >> 9, frame[i + 2:i + 2 + (head & 511)]
        i += 2 + (head & 511)
        if kind == 0:
            break
        if kind == 2 and len(data) > 1:
            # 3 is a hardware address: the description says more.
            port = '' if data[0] == 3 else plain(data[1:])
        elif kind == 4:
            about = plain(data)
        elif kind == 5:
            name = plain(data)
    return {'name': name, 'port': port or about}

def through(address):
    try:
        out = subprocess.run(['ip', '-o', '-4', 'addr', 'show', 'to', address], capture_output=True, text=True, timeout=3).stdout.split()
        card = out[1].split('@')[0]
    except (OSError, IndexError, subprocess.SubprocessError):
        return ''
    if card in cards:
        return card
    # A card of its own for a tagged network.
    return next((x for x in cards if os.path.exists(os.path.join(NET, card, 'lower_' + x))), '')

def tell(body):
    h = http.client.HTTPSConnection(c['host'], c['port'], timeout=5, context=context)
    try:
        h.connect()
        if hashlib.sha256(h.sock.getpeercert(True)).hexdigest() != c['fingerprint']:
            raise OSError('another certificate')
        body['via'] = through(h.sock.getsockname()[0])
        h.request('POST', '/install/ports', json.dumps(body), {'Authorization': 'Bearer ' + c['token'], 'Content-Type': 'application/json'})
        r = h.getresponse()
        answer = r.read()
        # Nobody reads any more.
        if r.status in (401, 404):
            return {'then': 'off'}
        if r.status != 200:
            raise OSError(str(r.status))
        return json.loads(answer)
    finally:
        h.close()

macs = {card: value(card, 'address') for card in cards}
up = {card: value(card, 'carrier') == '1' for card in cards}
turns = {card: number(card, 'carrier_changes') for card in cards}
changed = {}
seen = {}
blinking = None
asked = failed = None
reached = time.monotonic()
last = 0
while True:
    now = time.monotonic()
    for card in cards:
        is_up, count = value(card, 'carrier') == '1', number(card, 'carrier_changes')
        # Out and in again between two looks counts too.
        if is_up != up[card] or count != turns[card]:
            changed[card] = now
        up[card], turns[card] = is_up, count
    if ears:
        for s in select.select(list(ears), [], [], 0.2)[0]:
            try:
                seen[ears[s]] = neighbour(s.recv(2048))
            except OSError:
                pass
    else:
        time.sleep(0.2)
    if blinking and blinking.poll() is not None:
        # It ends by itself; at once means that the card cannot do it.
        if blinking.returncode != 0:
            failed = asked
        blinking = None
    if now - last < EVERY:
        continue
    last = now
    body = {'macs': [m for m in macs.values() if m], 'failed': failed, 'ports': [{
        'name': card, 'up': up[card],
        'speed': number(card, 'speed') if up[card] else None,
        'ago': round(now - changed[card], 1) if card in changed else None,
        # What was heard before the cable was pulled is no longer true.
        'neighbour': seen.get(card) if up[card] else None,
    } for card in cards]}
    for card in cards:
        if not up[card]:
            seen.pop(card, None)
    try:
        answer = tell(body)
    except (OSError, ValueError, http.client.HTTPException):
        if now - reached > GIVE_UP:
            sys.exit(10)
        continue
    reached = time.monotonic()
    blink = answer.get('blink')
    if blink and blink.get('id') != asked and blink.get('port') in cards:
        asked, failed = blink['id'], None
        if blinking:
            blinking.terminate()
        blinking = quiet('ethtool', '-p', blink['port'], '15')
        if not blinking:
            failed = asked
    if answer.get('then') == 'off':
        sys.exit(10)
    if answer.get('then') == 'install':
        sys.exit(0)
`;
