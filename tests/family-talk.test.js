import test from 'node:test';
import assert from 'node:assert/strict';
import {createFamilyTalk} from '../client/src/game/mechanics/familyTalk.js';
import {useGame} from '../client/src/store/game.js';
import {caption} from '../client/src/game/audio/captions.js';
import english from '../client/src/game/audio/voice-bank.json' with {type: 'json'};
import malayalam from '../client/src/game/audio/voice-bank-ml.json' with {type: 'json'};

function enterRoom(t, level, brother) {
  const original = useGame.getState();
  useGame.setState({playing: true, modal: null, line: '', hint: '', save: {...original.save, level, brother, step: 0, sailing: false}});
  t.after(() => useGame.setState(original, true));
  return createFamilyTalk();
}

test('both brothers and both parents have voiced, translated exchanges before and after the voyage', async t => {
  for (const level of [0, 7]) for (const parent of ['Mother', 'Father']) for (const brother of ['Toto', 'Joel']) {
    await t.test([level, parent, brother].join(' '), t => {
      const talk = enterRoom(t, level, brother);
      assert.ok(talk.start(parent, brother, level));
      const speakers = new Set();
      while (talk.active) {
        const line = useGame.getState().line;
        assert.ok(english[line]?.duration > 0 && malayalam[line]?.duration > 0, line);
        const en = caption(line, 'en');
        assert.match(caption(line, 'ml').text, /\p{Script=Malayalam}/u);
        assert.notEqual(caption(line, 'es').text, en.text);
        speakers.add(en.speaker);
        talk.update(true);
        assert.equal(useGame.getState().line, line);
        useGame.setState({line: ''});
        talk.update(true);
      }
      assert.deepEqual(speakers, new Set([parent, brother]));
      assert.ok(talk.start(parent, brother, level));
      talk.cancel();
      assert.equal(useGame.getState().line, '');
    });
  }
});

test('a family exchange waits for existing speech, pauses, and yields to distance or story playback', t => {
  const talk = enterRoom(t, 0, 'Joel');
  useGame.setState({line: 'Joel: All aboard.'});
  assert.ok(talk.start('Father', 'Joel', 0));
  assert.equal(useGame.getState().line, 'Joel: All aboard.');
  talk.update(false);
  assert.equal(talk.active, null);
  assert.equal(useGame.getState().line, 'Joel: All aboard.');
  assert.ok(talk.start('Mother', 'Joel', 0));
  useGame.setState({line: '', modal: 'pause'});
  talk.update(true);
  assert.equal(useGame.getState().line, '');
  useGame.getState().close();
  talk.update(true);
  assert.match(useGame.getState().line, /^Mother:/);
  talk.update(false);
  assert.equal(useGame.getState().line, '');
  assert.equal(talk.active, null);
  assert.ok(talk.start('Mother', 'Joel', 0));
  useGame.setState({line: 'Toto: Back on dry land.'});
  talk.update(true);
  assert.equal(talk.active, null);
  assert.equal(useGame.getState().line, 'Toto: Back on dry land.');
});
