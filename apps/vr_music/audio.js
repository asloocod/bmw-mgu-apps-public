'use strict';
// Adapted from leschi/mgu-media-client, MIT. See NOTICE.
const AM = 'org.genivi.am.commandinterface.CommandControl';
const MP = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';

function oneLine(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
function withTimeout(pr, ms, what) {
    return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error(what+' timed out')),ms);
        Promise.resolve(pr).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
    });
}
function arr(r) { if (Array.isArray(r)) return r; if (r && typeof r === 'object') for (const k in r) if (Array.isArray(r[k])) return r[k]; return []; }

/** resolves once the proxy's service is there; rejects after ms */
function waitAvailable(sig, px, ms) {
    return new Promise((resolve, reject) => {
        let done = false;
        const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('service not found in ' + ms / 1000 + ' s (not offered, or not allowed for this app)')); } }, ms);
        sig.onAvailable(px, (a) => { if (a && !done) { done = true; clearTimeout(timer); resolve(); } }).catch(() => {});
    });
}

/**
 * The AudioManager connection alone: the app's source on the media sink -> { release() ... }. Throws when the
 * AudioManager or the source isn't there.
 */
async function connectSource(sig, add, opts) {
    const scale = opts && opts.scale != null ? opts.scale : 1;
    const w = (ms) => wait(ms * scale);
    const call = (px, m, a, ms) => withTimeout(sig.call(px, m, a || {}, ms || 8000), (ms || 8000) + 2000, m);
    const am = await withTimeout(sig.proxy(AM, '1'), 8000, 'proxy AM');
    await waitAvailable(sig, am, 10000);
    const lists = await Promise.all([call(am, 'getListMainSources'), call(am, 'getListMainSinks'), call(am, 'getListMainConnections')]);
    const src = arr(lists[0]).find((x) => /oap.?generic.?media/i.test(x.name));
    const snk = arr(lists[1]).find((x) => /mediasink.?front/i.test(x.name));
    if (!src || !snk) throw new Error('no OAPGenericMedia source or media sink');
    const sinkId = snk.sinkID;
    // OapGenericMedia is shared. Never take another app's connection.
    if (arr(lists[2]).some(c => c.sourceID === src.sourceID)) throw new Error('busy');
    const prev = arr(lists[2]).find((c) => c.sinkID === sinkId && c.sourceID !== src.sourceID) || null;
    const good = (x) => !!x && (x.amError === undefined || x.amError === 'E_OK' || x.amError === 0);
    let r = await call(am, 'connect', { sourceID: src.sourceID, sinkID: sinkId });
    if (!good(r)) {
        add('am: connect ' + oneLine(JSON.stringify(r), 60) + ', again');
        await w(1500);
        r = await call(am, 'connect', { sourceID: src.sourceID, sinkID: sinkId });
    }
    const conn = good(r) ? r.mainConnectionID : null;
    // the sound goes to nobody until the connection stands (as PllanaCast: up to a few seconds)
    let cs = '';
    for (let k = 0; conn != null && k < 30; k++) {
        const c = arr(await call(am, 'getListMainConnections')).find((x) => x.mainConnectionID === conn);
        cs = c ? c.connectionState : 'gone';
        if (c && (cs === undefined || cs === 'CS_CONNECTED' || cs === 2)) break;
        await w(100);
    }
    if (conn != null) add('am: connection ' + conn + ' ' + cs);
    add('am: ' + (prev ? 'source ' + prev.sourceID + ' was on sink ' + sinkId + '; ' : '') + 'connect ' + src.sourceID + ' -> ' + sinkId + ': ' + oneLine(JSON.stringify(r), 60));

    if (conn == null) throw new Error('unavailable');
    const release = async () => {
        const active = arr(await call(am, 'getListMainConnections'));
        if (active.some(c => c.mainConnectionID === conn && c.sourceID === src.sourceID && c.sinkID === sinkId))
            await call(am, 'disconnect', { mainConnectionID: conn });
    };
    /** why nothing can be heard ('' when the connection stands) */
    const problem = async () => {
        if (conn == null) return 'the car gives no sound connection (' + (r && r.amError) + ')';
        const c = arr(await call(am, 'getListMainConnections')).find((x) => x.mainConnectionID === conn);
        if (!c || c.sourceID !== src.sourceID || c.sinkID !== sinkId) return 'gone';
        return c.connectionState !== undefined && c.connectionState !== 'CS_CONNECTED' && c.connectionState !== 2 ? 'the car holds the sound (' + c.connectionState + ')' : '';
    };
    return { am, call, w, prev, sinkId, conn, release, problem };
}

/**
 * opts.scale: times scale for the waits (the tests run fast). Throws when the AudioManager or the player
 * isn't there; then nothing was connected.
 */
async function openMedia(sig, add, opts) {
    const src = await connectSource(sig, add, opts);
    let m;
    try { if (await src.problem()) throw new Error('busy'); m = await openPlayer(sig, src); } catch (e) { await src.release(); throw e; }
    m.close = async () => {
        if (m.closed) return;
        m.closed = true;
        if (!await src.problem().catch(() => 'gone')) await m.button('PAUSE').catch(() => {});
        await src.release();
    };
    return m;
}

/** BMW's player alone, on a connection of connectSource */
async function openPlayer(sig, src) {
    const { call, w, prev, sinkId, conn, problem } = src;
    const m = { sig, call, prev, sinkId, conn, problem, closed: false };
    m.mp = await withTimeout(sig.proxy(MP, 'OapGenericMedia'), 8000, 'proxy MP');
    await waitAvailable(sig, m.mp, 10000);

    m.get = (f) => withTimeout(new Promise((res) => setImmediate(() => res(m.mp.getValue(f, 3000)))), 4000, f)
        .then((v) => oneLine(JSON.stringify(v), 160), (e) => 'error ' + oneLine(e && e.message, 60));
    m.seek = ms => call(m.mp, 'setTime', { newTimeElapsed: Math.round(ms) }, 4000);
    m.button = (b) => call(m.mp, 'sendButtonEvent', { button: b, action: 'PRESS' }, 4000).then(() => call(m.mp, 'sendButtonEvent', { button: b, action: 'RELEASE' }, 4000));
    /** playFile, then the state until it plays (a PLAY press after 2 s); polls: how many 0.5 s looks */
    m.play = async (path, polls) => {
        if (await problem()) throw new Error('busy');
        const answer = await call(m.mp, 'playFile', { path, languageCode: 0 });
        let state = '', playing = false;
        for (let k = 0; k < (polls || 8) && !playing; k++) {
            await w(500);
            state = await m.get('playerState');
            playing = /"PLAYER_STATE_PLAY"/.test(state);
            if (!playing && k === 3 && !await problem()) await m.button('PLAY').catch(() => {});
        }
        return { answer, playing, state };
    };
    return m;
}

module.exports = { openMedia, openPlayer, connectSource, waitAvailable, withTimeout, oneLine };
