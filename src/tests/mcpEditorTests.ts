// Tests for the agent-facing editor tools.
// Section A: pure timeline rules (no network).
// Section B: the real MCP endpoint over HTTP, with bearer auth (local server only, no external calls).
import assert from 'node:assert/strict';
import express from 'express';
import {
  EditorError,
  addAsset,
  addShapeClip,
  addOverlayClip,
  addSfxClip,
  addTextClip,
  createProjectRecord,
  setKeyframes,
  setTransition,
} from '../server/editorOps.ts';

import { CAPTION_BASELINE_FRACTION, captionPreviewPosition, SHAPE_PRESETS, applyShapePatch, drawShapeClip, isSafeColor, referenceResolution, shapeCssSize, shapePixelSize, shapePreviewPosition, type ShapeCanvasContext } from '../utils/shapeRender.ts';

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  PASS  ${name}`);
    })
    .catch((err) => {
      failed++;
      console.log(`  FAIL  ${name}\n        ${(err as Error).message}`);
    });
}

let seq = 0;
const newId = (prefix: string) => `${prefix}_${++seq}`;
const NOW = '2026-12-01T00:00:00.000Z';
const fresh = () =>
  createProjectRecord({
    projectId: 'proj_000000000000000000000000',
    name: 'Test',
    aspectRatio: '16:9',
    fps: 30,
    script: '',
    now: NOW,
  });

async function sectionA() {
  console.log('\nSection A: timeline rules');

  await check('new project has the four editor tracks and 1920x1080 for 16:9', () => {
    const p = fresh();
    assert.deepEqual(p.tracks.map((t) => t.id), ['track-text', 'track-overlay', 'track-video', 'track-audio-sfx']);
    assert.deepEqual(p.settings.resolution, { width: 1920, height: 1080 });
  });

  await check('text layer lands on the text track with its style and position', () => {
    const p = fresh();
    const c = addTextClip(p, { text: 'Hello', startTime: 1, duration: 3, positionY: 35, color: '#ff0000' }, NOW, newId);
    assert.equal(c.trackId, 'track-text');
    assert.equal(c.type, 'text');
    assert.equal(c.textProps?.content, 'Hello');
    assert.equal(c.transform.positionY, 35);
    assert.equal(p.durationSeconds, 4);
  });

  await check('empty text is rejected', () => {
    assert.throws(() => addTextClip(fresh(), { text: '  ', startTime: 0, duration: 1 }, NOW, newId), EditorError);
  });

  await check('negative start time and zero duration are rejected', () => {
    assert.throws(() => addTextClip(fresh(), { text: 'x', startTime: -1, duration: 1 }, NOW, newId), EditorError);
    assert.throws(() => addTextClip(fresh(), { text: 'x', startTime: 0, duration: 0 }, NOW, newId), EditorError);
  });

  await check('overlay uses the asset, needs a video or image, and lands on the overlay track', () => {
    const p = fresh();
    const a = addAsset(p, { url: 'https://example.com/a.mp4', name: 'clip', type: 'video', duration: 5 }, NOW, newId);
    const audio = addAsset(p, { url: 'https://example.com/a.mp3', name: 'voice', type: 'audio', duration: 9 }, NOW, newId);
    const c = addOverlayClip(p, { assetId: a.id, startTime: 0, scale: 0.5, opacity: 0.8 }, NOW, newId);
    assert.equal(c.trackId, 'track-overlay');
    assert.equal(c.duration, 5);
    assert.equal(c.mediaId, a.id);
    assert.equal(c.transform.scale, 0.5);
    assert.throws(() => addOverlayClip(p, { assetId: audio.id, startTime: 0 }, NOW, newId), /Use add_sfx/);
  });

  await check('sfx needs an audio asset and sets volume', () => {
    const p = fresh();
    const v = addAsset(p, { url: 'https://example.com/v.mp4', name: 'clip', type: 'video', duration: 5 }, NOW, newId);
    const s = addAsset(p, { url: 'https://example.com/s.mp3', name: 'whoosh', type: 'audio', duration: 1.2 }, NOW, newId);
    const c = addSfxClip(p, { assetId: s.id, startTime: 2, volume: 0.4 }, NOW, newId);
    assert.equal(c.trackId, 'track-audio-sfx');
    assert.equal(c.audioProps.volume, 0.4);
    assert.throws(() => addSfxClip(p, { assetId: v.id, startTime: 0 }, NOW, newId), /needs an audio asset/);
  });

  await check('image asset defaults to 5 seconds; video asset without duration is rejected', () => {
    const p = fresh();
    assert.equal(addAsset(p, { url: 'https://example.com/i.png', name: 'still', type: 'image' }, NOW, newId).duration, 5);
    assert.throws(() => addAsset(p, { url: 'https://example.com/v.mp4', name: 'v', type: 'video' }, NOW, newId), /duration/);
  });

  await check('keyframes replace the old set, are sorted, and fade in cleanly', () => {
    const p = fresh();
    const c = addTextClip(p, { text: 'Title', startTime: 0, duration: 2 }, NOW, newId);
    setKeyframes(p, c.id, [{ timeOffset: 0.5, property: 'opacity', value: 1 }], NOW, newId);
    const out = setKeyframes(p, c.id, [
      { timeOffset: 1, property: 'scale', value: 1.1 },
      { timeOffset: 0, property: 'opacity', value: 0, easing: 'linear' },
    ], NOW, newId);
    assert.equal(out.length, 2);
    assert.equal(out[0].timeOffset, 0);
    assert.equal(out[0].easing, 'linear');
    assert.equal(out[1].easing, 'easeInOut');
    assert.equal(c.keyframes?.length, 2);
  });

  await check('keyframes outside the clip or with bad values are rejected', () => {
    const p = fresh();
    const c = addTextClip(p, { text: 'T', startTime: 0, duration: 2 }, NOW, newId);
    assert.throws(() => setKeyframes(p, c.id, [{ timeOffset: 2.5, property: 'opacity', value: 1 }], NOW, newId), /timeOffset/);
    assert.throws(() => setKeyframes(p, c.id, [{ timeOffset: 0, property: 'opacity', value: 3 }], NOW, newId), /value/);
    assert.throws(() => setKeyframes(p, c.id, [{ timeOffset: 0, property: 'color' as never, value: 1 }], NOW, newId), /property/);
    assert.throws(() => setKeyframes(p, 'clip_missing', [], NOW, newId), /Clip not found/);
  });

  await check('transition is set on the right edge and duration is bounded', () => {
    const p = fresh();
    const c = addTextClip(p, { text: 'T', startTime: 0, duration: 2 }, NOW, newId);
    setTransition(p, c.id, 'in', 'dissolve', 0.5, NOW, newId);
    setTransition(p, c.id, 'out', 'glitch', 1, NOW, newId);
    assert.equal(c.transitionIn?.type, 'dissolve');
    assert.equal(c.transitionOut?.type, 'glitch');
    assert.throws(() => setTransition(p, c.id, 'in', 'dissolve', 0.05, NOW, newId), /transition duration/);
    assert.throws(() => setTransition(p, c.id, 'in', 'spin' as never, 0.5, NOW, newId), /Transition type/);
  });

  await check('clip limit is enforced', () => {
    const p = fresh();
    for (let i = 0; i < 500; i++) addTextClip(p, { text: 't', startTime: 0, duration: 0.5 }, NOW, newId);
    assert.throws(() => addTextClip(p, { text: 't', startTime: 0, duration: 0.5 }, NOW, newId), /limit/);
  });
}

async function sectionB() {
  console.log('\nSection B: MCP endpoint over HTTP');
  process.env.MCP_API_KEY = 'test_mcp_key_0123456789abcdef';
  const { registerMcpRoutes } = await import('../server/mcpServer.ts');
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  registerMcpRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}/mcp`;
  const auth = { Authorization: `Bearer ${process.env.MCP_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

  const parseBody = async (res: Response) => {
    const text = await res.text();
    const dataLine = text.split('\n').find((l) => l.startsWith('data: '));
    return JSON.parse(dataLine ? dataLine.slice(6) : text);
  };

  let sessionId = '';
  try {
    await check('POST /mcp without bearer token returns 401', async () => {
      const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{}' });
      assert.equal(res.status, 401);
    });

    await check('initialize with bearer token opens a session', async () => {
      const res = await fetch(base, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }),
      });
      assert.equal(res.status, 200);
      sessionId = res.headers.get('mcp-session-id') || '';
      assert.ok(sessionId, 'expected mcp-session-id header');
      await res.text();
      await fetch(base, { method: 'POST', headers: { ...auth, 'mcp-session-id': sessionId }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
    });

    const call = async (id: number, name: string, args: Record<string, unknown>) => {
      const res = await fetch(base, {
        method: 'POST',
        headers: { ...auth, 'mcp-session-id': sessionId },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
      });
      const body = await parseBody(res);
      const text = body.result?.content?.[0]?.text ?? '';
      return { isError: Boolean(body.result?.isError), text, json: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : null };
    };

    let projectId = '';
    let clipId = '';
    let assetId = '';

    await check('tools are listed with the new names', async () => {
      const res = await fetch(base, { method: 'POST', headers: { ...auth, 'mcp-session-id': sessionId }, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) });
      const names = ((await parseBody(res)).result.tools as Array<{ name: string }>).map((t) => t.name);
      for (const n of ['create_project', 'add_asset', 'list_assets', 'get_timeline', 'add_text_layer', 'place_on_overlay', 'add_sfx', 'set_keyframes', 'add_transition']) {
        assert.ok(names.includes(n), `missing tool ${n}`);
      }
      assert.ok(names.includes('auto_edit_video'), 'existing auto_edit_video must remain');
    });

    await check('create_project returns a projectId and links', async () => {
      const r = await call(10, 'create_project', { name: 'Motion test', aspectRatio: '9:16' });
      assert.equal(r.isError, false, r.text);
      projectId = r.json.projectId;
      assert.match(projectId, /^proj_[a-f0-9]{24}$/);
      assert.deepEqual(r.json.resolution, { width: 1080, height: 1920 });
    });

    await check('add_text_layer then get_timeline shows the clip with its text', async () => {
      const r = await call(11, 'add_text_layer', { projectId, text: 'Welcome', startTime: 0.5, duration: 2.5, fontSize: 72, color: '#00ffcc' });
      assert.equal(r.isError, false, r.text);
      clipId = r.json.clipId;
      const t = await call(12, 'get_timeline', { projectId });
      assert.equal(t.json.clips.length, 1);
      assert.equal(t.json.clips[0].text, 'Welcome');
      assert.equal(t.json.durationSeconds, 3);
    });

    await check('set_keyframes via MCP stores the animation', async () => {
      const r = await call(13, 'set_keyframes', { projectId, clipId, keyframes: [
        { timeOffset: 0, property: 'opacity', value: 0 },
        { timeOffset: 0.6, property: 'opacity', value: 1 },
        { timeOffset: 0.6, property: 'positionY', value: -40, easing: 'easeOut' },
      ] });
      assert.equal(r.isError, false, r.text);
      assert.equal(r.json.keyframeCount, 3);
    });

    await check('out-of-range keyframe returns a tool error, not a crash', async () => {
      const r = await call(14, 'set_keyframes', { projectId, clipId, keyframes: [{ timeOffset: 9, property: 'opacity', value: 1 }] });
      assert.equal(r.isError, true);
      assert.match(r.text, /timeOffset/);
    });

    await check('add_asset rejects localhost and private addresses', async () => {
      const r = await call(15, 'add_asset', { projectId, url: 'http://127.0.0.1/x.mp4', name: 'x', type: 'video', duration: 3 });
      assert.equal(r.isError, true);
    });

    await check('add_asset accepts a public URL, then place_on_overlay uses it', async () => {
      const a = await call(16, 'add_asset', { projectId, url: 'https://example.com/logo.png', name: 'logo', type: 'image' });
      assert.equal(a.isError, false, a.text);
      assetId = a.json.assetId;
      const o = await call(17, 'place_on_overlay', { projectId, assetId, startTime: 0, scale: 0.3, positionX: 800, positionY: -400 });
      assert.equal(o.isError, false, o.text);
    });

    await check('add_transition via MCP on the text clip', async () => {
      const r = await call(18, 'add_transition', { projectId, clipId, edge: 'in', type: 'wipe_left', duration: 0.4 });
      assert.equal(r.isError, false, r.text);
    });

    await check('unknown project id returns a tool error', async () => {
      const r = await call(19, 'get_timeline', { projectId: 'proj_ffffffffffffffffffffffff' });
      assert.equal(r.isError, true);
      assert.match(r.text, /not found/);
    });

    await check('add_shape via MCP stores a rect with its props', async () => {
      const r = await call(21, 'add_shape', { projectId, kind: 'rect', startTime: 0, duration: 3, widthPct: 100, heightPct: 18, fill: 'rgba(0, 0, 0, 0.6)', positionY: 380 });
      assert.equal(r.isError, false, r.text);
      assert.equal(r.json.shape.kind, 'rect');
      const bad = await call(22, 'add_shape', { projectId, kind: 'rect', startTime: 0, duration: 3, widthPct: 10, heightPct: 10, fill: 'url(evil)' });
      assert.equal(bad.isError, true);
    });

    await check('final timeline has text, overlay, shape, and transition as expected', async () => {
      const t = await call(20, 'get_timeline', { projectId });
      const tracks = t.json.clips.map((c: { trackId: string }) => c.trackId).sort();
      assert.deepEqual(tracks, ['track-overlay', 'track-overlay', 'track-text']);
      assert.ok(t.json.clips.some((c: { type: string }) => c.type === 'shape'));
      const text = t.json.clips.find((c: { trackId: string }) => c.trackId === 'track-text');
      assert.equal(text.transitionIn, 'wipe_left');
      assert.equal(text.keyframes.length, 3);
    });
  } finally {
    server.close();
  }
}


async function sectionC() {
  console.log('\nSection C: shapes');

  await check('colors: hex and rgb/rgba pass, CSS injection and names fail', () => {
    for (const ok of ['#fff', '#ff8800', '#ff880080', 'rgb(255, 136, 0)', 'rgba(0, 0, 0, 0.5)']) assert.equal(isSafeColor(ok), true, ok);
    for (const bad of ['red', 'url(x)', '#zzz', 'rgb(0,0,0); background:red', 'expression(1)', '']) assert.equal(isSafeColor(bad), false, bad);
  });

  await check('preview position: pixel offsets become the same share of the frame as in export', () => {
    assert.deepEqual(shapePreviewPosition(0, 0, '16:9'), { left: 'calc(50% + 0.0000%)', top: 'calc(50% + 0.0000%)' });
    assert.deepEqual(shapePreviewPosition(960, 540, '16:9'), { left: 'calc(50% + 50.0000%)', top: 'calc(50% + 50.0000%)' });
    assert.deepEqual(shapePreviewPosition(0, 540, '9:16'), { left: 'calc(50% + 0.0000%)', top: 'calc(50% + 28.1250%)' });
    assert.equal(referenceResolution('16:9').width, 1920);
    assert.equal(referenceResolution('unknown').width, 1920);
  });

  await check('shape panel rules: valid edits apply, invalid ones are rejected and unchanged', () => {
    const base = { kind: 'rect' as const, widthPct: 50, heightPct: 50, fill: '#ff8800' };
    const ok = applyShapePatch(base, { widthPct: 75 });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.value.widthPct, 75);
    for (const bad of [{ widthPct: 0 }, { widthPct: 101 }, { heightPct: NaN }, { fill: 'red' }, { kind: 'star' as never }, { strokeColor: '#000000', strokeWidth: 0 }, { strokeColor: 'url(x)', strokeWidth: 2 }]) {
      const r = applyShapePatch(base, bad as never);
      assert.equal(r.ok, false, JSON.stringify(bad));
      if (!r.ok) assert.ok(r.error.length > 0);
    }
  });

  await check('shape panel rules: border on/off and size presets', () => {
    const base = { kind: 'ellipse' as const, widthPct: 20, heightPct: 20, fill: '#00ff00' };
    const on = applyShapePatch(base, { strokeColor: '#ffffff', strokeWidth: 4 });
    assert.ok(on.ok && on.value.strokeColor === '#ffffff' && on.value.strokeWidth === 4);
    if (!on.ok) return;
    const off = applyShapePatch(on.value, { strokeColor: undefined, strokeWidth: undefined });
    assert.ok(off.ok && off.value.strokeColor === undefined && off.value.strokeWidth === undefined);
    assert.equal(SHAPE_PRESETS.fullWidthBar.heightPct, 18);
    assert.equal(SHAPE_PRESETS.fullFrame.widthPct, 100);
  });

  await check('caption preview placement: 80% height plus offset, same as export', () => {
    assert.deepEqual(captionPreviewPosition(0, 0, '16:9'), { left: 'calc(50% + 0.0000%)', top: 'calc(80% + 0.0000%)' });
    assert.deepEqual(captionPreviewPosition(0, 108, '16:9'), { left: 'calc(50% + 0.0000%)', top: 'calc(80% + 10.0000%)' });
    assert.equal(CAPTION_BASELINE_FRACTION, 0.8);
  });

  await check('shape size is a percent of the frame, in pixels and CSS', () => {
    const props = { kind: 'rect' as const, widthPct: 50, heightPct: 25, fill: '#000000' };
    assert.deepEqual(shapePixelSize(props, 1920, 1080), { width: 960, height: 270 });
    assert.deepEqual(shapeCssSize(props), { width: '50%', height: '25%' });
  });

  await check('addShapeClip puts a rect on the overlay track with props and transform', () => {
    const p = fresh();
    const c = addShapeClip(p, { kind: 'rect', startTime: 1, duration: 4, widthPct: 100, heightPct: 20, fill: '#112233', strokeColor: '#ffffff', strokeWidth: 3, positionY: 300 }, NOW, newId);
    assert.equal(c.type, 'shape');
    assert.equal(c.trackId, 'track-overlay');
    assert.equal(c.shapeProps?.kind, 'rect');
    assert.equal(c.shapeProps?.strokeWidth, 3);
    assert.equal(c.transform.positionY, 300);
    assert.equal(p.durationSeconds, 5);
  });

  await check('addShapeClip rejects bad kind, size, color, and stroke settings', () => {
    const base = { kind: 'ellipse' as const, startTime: 0, duration: 2, widthPct: 10, heightPct: 10, fill: '#ffffff' };
    const p = fresh();
    assert.throws(() => addShapeClip(p, { ...base, kind: 'star' as never }, NOW, newId), /kind/);
    assert.throws(() => addShapeClip(p, { ...base, widthPct: 0 }, NOW, newId), /widthPct/);
    assert.throws(() => addShapeClip(p, { ...base, heightPct: 150 }, NOW, newId), /heightPct/);
    assert.throws(() => addShapeClip(p, { ...base, fill: 'red' }, NOW, newId), /fill/);
    assert.throws(() => addShapeClip(p, { ...base, strokeColor: '#000', strokeWidth: 0 }, NOW, newId), /strokeWidth/);
    assert.equal(p.clips.length, 0);
  });

  await check('drawShapeClip: draws only inside the clip time, centered, with keyframes applied', () => {
    const p = fresh();
    const c = addShapeClip(p, { kind: 'rect', startTime: 2, duration: 2, widthPct: 50, heightPct: 50, fill: '#ff0000', positionX: 100 }, NOW, newId);
    setKeyframes(p, c.id, [{ timeOffset: 0, property: 'opacity', value: 0, easing: 'linear' }, { timeOffset: 1, property: 'opacity', value: 1, easing: 'linear' }], NOW, newId);
    const calls: string[] = [];
    const ctx: ShapeCanvasContext = {
      save: () => calls.push('save'), restore: () => calls.push('restore'),
      translate: (x, y) => calls.push(`translate ${x} ${y}`), rotate: () => calls.push('rotate'), scale: () => calls.push('scale'),
      beginPath: () => calls.push('begin'), rect: (x, y, w, h) => calls.push(`rect ${x} ${y} ${w} ${h}`),
      ellipse: () => calls.push('ellipse'), fill: () => calls.push('fill'), stroke: () => calls.push('stroke'),
      fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    };
    drawShapeClip(ctx, c, 1, 1920, 1080); // before the clip: nothing
    assert.equal(calls.length, 0);
    drawShapeClip(ctx, c, 2.5, 1920, 1080);
    assert.ok(calls.includes('translate 1060 540'), calls.join(' | '));
    assert.ok(calls.includes('rect -480 -270 960 540'), calls.join(' | '));
    assert.ok(calls.includes('fill'));
    assert.ok(!calls.includes('stroke'));
    assert.equal(calls.indexOf('save'), 0);
    assert.equal(calls.indexOf('restore'), calls.length - 1);
    assert.equal(ctx.fillStyle, '#ff0000');
  });

  await check('drawShapeClip: ellipse uses ellipse(), and stroke is drawn when set', () => {
    const p = fresh();
    const c = addShapeClip(p, { kind: 'ellipse', startTime: 0, duration: 1, widthPct: 20, heightPct: 20, fill: '#00ff00', strokeColor: '#000000', strokeWidth: 4 }, NOW, newId);
    const calls: string[] = [];
    const ctx: ShapeCanvasContext = {
      save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, beginPath() {}, rect() { calls.push('rect'); },
      ellipse(x, y, rx, ry) { calls.push(`ellipse ${rx} ${ry}`); }, fill() { calls.push('fill'); }, stroke() { calls.push('stroke'); },
      fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    };
    drawShapeClip(ctx, c, 0.5, 1920, 1080);
    assert.deepEqual(calls, ['ellipse 192 108', 'fill', 'stroke']);
    assert.equal(ctx.lineWidth, 4);
  });
}

async function main() {
  await sectionA();
  await sectionB();
  await sectionC();
  console.log(`\nTOTAL  ${passed + failed}  PASSED: ${passed}  FAILED: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
