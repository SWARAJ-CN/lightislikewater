import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import story from '../client/src/game/opening/story.json' with {type:'json'};
import en from '../client/src/game/opening/performances-en.json' with {type:'json'};
import ml from '../client/src/game/opening/performances-ml.json' with {type:'json'};
import {cleanSave,mergeSave,fresh,advance} from '../shared/game-data/progress.js';
import {useGame} from '../client/src/store/game.js';
import {chapters} from '../shared/game-data/chapters.js';

test('opening history migrates legacy saves, survives progression and merges across profiles',()=>{
  assert.equal(cleanSave({}).openingSeen,false);
  assert.equal(cleanSave({started:true}).openingSeen,true);
  const interrupted={...fresh(),started:true};
  assert.equal(cleanSave(interrupted).openingSeen,false);
  const seen={...interrupted,openingSeen:true,step:chapters[0].tasks.length-1};
  assert.equal(advance(seen).openingSeen,true);
  assert.equal(mergeSave(seen,{...interrupted,updated:Date.now()}).openingSeen,true);
});

test('each opening performance has a local recording, facial cues and all three subtitle languages',async()=>{
  assert.deepEqual([...new Set(story.map(row=>row[0]))],[1,2,3,4]);
  for(const bank of [en,ml]){
    assert.equal(bank.length,story.length);
    for(const [i,clip] of bank.entries()){
      assert.ok(story[i].slice(2).every(line=>line.length>0));
      assert.ok(clip.duration>.5);
      assert.ok(Math.abs(Buffer.from(clip.mouth,'base64').length/75-clip.duration)<.07);
      assert.ok((await stat(new URL('../client/public/voices/'+clip.file,import.meta.url))).size>1000);
    }
  }
});

test('watching the website intro before signing in preserves a returning Chapter I checkpoint',()=>{
  const guest={...fresh(),openingSeen:true,updated:300};
  const account={...fresh(),started:true,step:2,pos:[-2.1,1.7],updated:100};
  for(const [first,second] of [[guest,account],[account,guest]]) {
    const merged=mergeSave(first,second);
    assert.equal(merged.openingSeen,true);
    assert.equal(merged.started,true);
    assert.equal(merged.step,2);
    assert.deepEqual(merged.pos,account.pos);
  }
});

test('finishing or skipping the startup movie enters Chapter I, while replay keeps the saved checkpoint',t=>{
  const previous=useGame.getState();
  t.after(()=>useGame.setState(previous,true));
  useGame.setState({save:fresh(),account:null});
  useGame.getState().showOpening('startup');
  assert.equal(useGame.getState().save.started,false);
  useGame.getState().finishOpening();
  const {save,modal,playing}=useGame.getState();
  assert.equal(modal,'intro');
  assert.equal(playing,true);
  assert.equal(save.openingSeen,true);
  assert.equal(save.started,true);
  assert.equal(save.level,0);
  assert.equal(save.step,0);
  useGame.getState().home();
  useGame.getState().showOpening();
  useGame.getState().finishOpening();
  assert.equal(useGame.getState().playing,false);
  assert.strictEqual(useGame.getState().save,save);
});
