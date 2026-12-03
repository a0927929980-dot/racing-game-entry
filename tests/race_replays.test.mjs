import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRaceEngine } from '../game/src/sim/raceEngine.js';
import { raceReplays, replayInput, replayEvidence, matchesReplay } from '../game/src/sim/replayDriver.js';
import { CARS } from '../game/src/data/cars.js';
import { TRACKS } from '../game/src/data/tracks.js';
import { createSetupScreen } from '../game/src/ui/setupScreen.js';
import { createResultsScreen } from '../game/src/ui/resultsScreen.js';
import { createDefaultProfile } from '../game/src/data/upgrades.js';

const shots = JSON.parse(readFileSync(new URL('../shots.json',import.meta.url)));
const root = name => new URL('../' + name, import.meta.url);

test('the four published shot URLs match the packaged game scenes and JPEGs', () => {
  assert.deepEqual(shots.map(s => s.name), readdirSync(root('screenshots')).sort());
  assert.deepEqual(shots.map(s => new URLSearchParams(s.query).get('shot')), ['cover','combat','garage','finish']);
  for (const shot of shots) {
    assert.match(shot.name,/^[A-Za-z0-9._-]+\.jpg$/);
    const bytes = readFileSync(root('screenshots/' + shot.name));
    assert.ok(bytes.length < 250000);
    assert.equal(bytes.readUInt16BE(0),0xffd8);
    let offset = 2;
    while (![0xffc0,0xffc2].includes(bytes.readUInt16BE(offset))) {
      offset += 2 + bytes.readUInt16BE(offset + 2);
    }
    assert.deepEqual([bytes.readUInt16BE(offset + 7),bytes.readUInt16BE(offset + 5)], [1280,720]);
  }
});

for (const shot of shots) {
  const query = new URLSearchParams(shot.query), scene = query.get('shot');
  test('replay scene ' + scene, () => {
    if (scene === 'garage') {
      const host = { addEventListener() {}, querySelectorAll: () => [] };
      createSetupScreen(host, {}).render(createDefaultProfile());
      for (const { id } of CARS) assert.ok(host.innerHTML.includes('data-car-id="' + id + '"'));
      for (const { id } of TRACKS) assert.ok(host.innerHTML.includes('data-track-id="' + id + '"'));
      for (const control of ['mode', 'weather', 'upgrade']) assert.ok(host.innerHTML.includes('data-' + control + '-id'));
      return;
    }
    const [trackId, carId, seed] = raceReplays[scene];
    assert.equal(Number(query.get('seed')),seed);
    const e = createRaceEngine({ trackId,carId,seed,mode:'race' });
    for (let tick = 0; tick < 8500 && e.phase !== 'finished'; tick++) {
      e.step(1/60,replayInput(e,scene,tick));
      if (scene === 'finish' || e.phase !== 'racing') continue;
      const frame = replayEvidence(e);
      if (!matchesReplay(scene,frame)) continue;
      if (scene === 'cover') {
        assert.equal(frame.speed,268);
        assert.equal(frame.lap,2);
        assert.ok(frame.nearbyCars >= 3 && frame.lineDistance < 260 && frame.tier >= 2 && frame.nitroActive && frame.held);
      } else {
        assert.equal(e.weather,'rain');
        assert.ok(frame.missile && frame.shield && frame.touching && frame.bend > 0.004);
      }
      return;
    }
    assert.equal(scene,'finish','race ended without the requested live frame');
    const result = e.getResultsSnapshot();
    assert.ok(result.playerRank <= 2);
    const times = result.rankings.map(r => r.finishTimeMs);
    assert.ok(times[5] - times[0] >= 4000 && times[5] - times[0] <= 6000);
    assert.ok(result.rankings.every(r => r.lapTimes.length === 3));
    const host = {};
    createResultsScreen(host, {}).render(result);
    assert.doesNotMatch(host.innerHTML,/YOU\s*\(YOU\)/);
    assert.match(host.innerHTML,/FASTEST LAP/);
  });
}
