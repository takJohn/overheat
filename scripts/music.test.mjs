import test from 'node:test';
import assert from 'node:assert/strict';
import { audio } from '../src/audio.js';

function engine(t) {
  const music = new audio.constructor();
  music.activeMode = 'stage';
  music.streamMode = 'stage';
  music.bgmEl = { paused: true, currentTime: 0, play: async () => { throw Error('blocked'); } };
  music.ctx = { state: 'running', decodeAudioData: async () => ({ duration: 100 }) };
  music.preloadBgm = async () => new ArrayBuffer(8);
  const starts = [];
  music._startMusicSource = buffer => starts.push(buffer);
  t.after(() => music._resetPlayback());
  return { music, starts };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('A blocked stream recovers without a second gesture', async t => {
  const { music, starts } = engine(t);
  music._tryPlayBgm();
  await settle();
  assert.equal(starts.length, 1);
});

test('Muted music cannot restart when a slow decode completes', async t => {
  const { music, starts } = engine(t);
  let finish;
  music.ctx.decodeAudioData = () => new Promise(resolve => { finish = resolve; });
  music._tryPlayBgm();
  await settle();
  music.bgmEl.pause = () => {};
  music.toggleMusic();
  finish({ duration: 100 });
  await settle();
  assert.equal(starts.length, 0);
  assert.equal(music.bgmNeedsPlay, false);
});

test('A late rejection from the hangar cannot restart the stage track', async t => {
  const { music, starts } = engine(t);
  music.activeMode = 'loadout';
  let reject;
  music.bgmEl.play = () => new Promise((_, fail) => { reject = fail; });
  music._tryPlayBgm();
  music._resetPlayback();
  music.activeMode = 'stage';
  music.streamMode = 'stage';
  reject(Error('source changed'));
  await settle();
  assert.equal(music.bgmNeedsPlay, false);
  assert.equal(starts.length, 0);
});

test('Stage music starts once through the effects audio context even during repeated inputs', async t => {
  const { music, starts } = engine(t);
  music.streamMode = null;
  let streams = 0;
  music.bgmEl.play = () => { streams++; };
  music._tryPlayBgm();
  music.recoverMusic();
  await settle();
  assert.equal(starts.length, 1);
  assert.equal(streams, 0);
});

test('Muting during stage startup cancels the pending source', async t => {
  const { music, starts } = engine(t);
  music.streamMode = null;
  music.bgmEl.pause = () => {};
  music._tryPlayBgm();
  music.toggleMusic();
  await settle();
  assert.equal(starts.length, 0);
  assert.equal(music.stagePending, false);
});

test('A failed stage decode falls back to its own stream', async t => {
  const { music, starts } = engine(t);
  music.streamMode = null;
  music._resolveUrl = url => url;
  music.ctx.decodeAudioData = async () => { throw new Error('decode failed'); };
  let streams = 0;
  music.bgmEl.play = () => { streams++; };
  music._tryPlayBgm();
  await settle();
  assert.equal(starts.length, 0);
  assert.equal(streams, 1);
  assert.equal(music.bgmEl.src, '/audio/bgm_stage.m4a');
});
