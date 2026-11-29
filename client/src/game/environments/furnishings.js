import {MathUtils, Vector3} from 'three';
import {clearPath} from '../mechanics/collision.js';
import {touchPoint} from '../mechanics/handContact.js';

// One line per position of a fixture. A single line describes a momentary action.
export const responses = {
  curtains: [
    ['Draw the curtains', 'The folds meet and the patch of daylight narrows.', 'cloth'],
    ['Open the curtains', 'Madrid appears between the folds again.', 'cloth']
  ],
  lamp: [
    ['Lower the wick', 'The little flame dwindles.', 'switch'],
    ['Turn up the wick', 'A pool of amber light returns.', 'switch']
  ],
  sconce: [
    ['Dim the wall lamp', 'The brass sconce goes dark.', 'switch'],
    ['Light the wall lamp', 'The brass sconce glows again.', 'switch']
  ],
  ceiling: [
    ['Dim the ceiling lamps', 'The five candle bulbs in each chandelier fade.', 'switch'],
    ['Light the ceiling lamps', 'Warm light returns overhead.', 'switch']
  ],
  shelfBook: [
    ['Pull out a book', 'A little blue volume slides out. Its spine is stamped with a ship.', 'page'],
    ['Return the book', 'The little ship slips back into the row.', 'page']
  ],
  deskBook: [
    ['Open the desk book', 'A pressed leaf marks the last page Joel read.', 'page'],
    ['Close the desk book', 'The pressed leaf stays between the pages.', 'page']
  ],
  atlas: [
    ['Open the atlas', 'A pencilled route crosses a pale blue sea.', 'page'],
    ['Close the atlas', 'The route disappears under the green cover.', 'page']
  ],
  drawer: [
    ['Open the ticket drawer', 'Old cinema tickets lie inside the top drawer.', 'door-open'],
    ['Close the ticket drawer', 'The drawer slides back into the dresser.', 'door-close']
  ],
  clock: [['Wind the mantel clock', 'A spring catches. The clock sounds two clear notes.', 'clock']],
  china: [['Tap the saucers', 'The porcelain answers with a bright little ring.', 'china']],
  cups: [['Study the china shelf', 'Three cups, six saucers and one little vase. Joel counts them twice.', 'ui']],
  pot: [['Tap the brass pot', 'The empty pot rings like a bell.', 'pot']],
  fruit: [['Turn an orange', 'The orange rolls against its neighbour in the bowl.', 'cloth']],
  plant: [['Brush the leaves', 'The leaves tremble and settle against the pot.', 'cloth']],
  courtyard: [['Tilt the courtyard picture', 'Behind the frame is a patch of unfaded plaster. The courtyard swings back into place.', 'frame']],
  madrid: [['Tilt the Madrid picture', 'A tiny painted figure is crossing the square beneath the arch.', 'frame']],
  rug: [['Trace the rug pattern', 'A golden thread follows the diamond underfoot.', 'cloth']],
  tap: [
    ['Turn on the tap', 'A thin stream runs into the sink.', 'tap'],
    ['Turn off the tap', 'The last drops fall into the basin.', 'tap']
  ],
  deskSketch: [
    ['Sketch a boat', 'A paper boat takes shape under the pencil.', 'page'],
    ['Erase the sketch', 'The pencil lines disappear from the paper.', 'page']
  ],
  napkin: [
    ['Unfold the napkin', 'The linen opens beside the fruit bowl.', 'cloth'],
    ['Fold the napkin', 'The two blue stripes meet at the fold.', 'cloth']
  ],
  recipes: [
    ['Pull out the recipe book', 'A bookmark shows where Mother left her orange cake recipe.', 'page'],
    ['Put the recipe book back', 'The bookmark peeks out from the shelf.', 'page']
  ],
  cutleryDrawer: drawer('cutlery', 'Two silver spoons lie side by side.'),
  postcardDrawer: drawer('postcard', 'A postcard shows the sea beneath a red sun.'),
  linenDrawer: drawer('linen', 'A folded tablecloth fills the drawer.'),
  buttonDrawer: drawer('button', 'Three spare buttons gleam in the tray.'),
  chartDrawer: drawer('chart', 'A folded chart has a compass rose in one corner.'),
  teaCupboard: cupboard('tea', 'A green tea tin stands inside.'),
  sinkCupboard: cupboard('sink', 'The blue washbowl rests beneath the sink.'),
  bakingCupboard: cupboard('baking', 'A copper cake tin waits on the shelf.'),
  cupboard: [
    ['Open the towel cupboard', 'A striped tea towel hangs inside the cupboard.', 'door-open'],
    ['Close the towel cupboard', 'The wooden panel slides back across the shelf.', 'door-close']
  ]
};

function drawer(name, description) {
  return [['Open the '+name+' drawer',description,'door-open'],
    ['Close the '+name+' drawer','The drawer slides back into the dresser.','door-close']];
}
function cupboard(name, description) {
  return [['Open the '+name+' cupboard',description,'door-open'],
    ['Close the '+name+' cupboard','The wooden panel slides back across the shelf.','door-close']];
}

export function createFurnishings() {
  const entries=new Map(), animating=new Set(), at=new Vector3();
  function add(id, kind, support, x, z, apply, reach=1.4) {
    const lines=responses[kind];
    const item={id, lines, support, x, z, apply, reach, value:0, target:0, age:0,
      hold:lines.length===2 ? .8 : ['rug','clock','fruit'].includes(kind) ? 1.2 : .35,
      touch(node,tx=0,ty=0,tz=0) {
        this.contact=touchPoint(node,tx,ty,tz);
        return this;
      }
    };
    entries.set(id,item);
    apply?.(0);
    return item;
  }
  function addAction(id,support,{label,onUse,contact,enabled,from,reach=1.45,hold=.45}) {
    entries.set(id,{id,support,label,onUse,contact,enabled,from,reach,hold});
  }
  function nearby(pos, colliders, save) {
    const result=[];
    for(const o of entries.values()) {
      if(o.enabled && !o.enabled(save)) continue;
      if(o.from && !o.from(pos)) continue;
      at.set(o.x || 0,0,o.z || 0);
      if(o.contact) o.contact(at,pos);
      else o.support.localToWorld(at);
      const distance=Math.hypot(pos.x-at.x,pos.z-at.z);
      if(distance>o.reach) continue;
      const barriers=colliders.filter(b=>b.support!==o.support);
      if(!clearPath(pos,at,barriers,.035)) continue;
      const label=o.label ? o.label(save) : o.lines[o.target][0];
      result.push({id:o.id,label,distance,contact:o.contact,support:o.support,hold:o.hold});
    }
    return result.sort((a,b)=>a.distance-b.distance);
  }
  function use(id,save) {
    const o=entries.get(id);
    if(!o || o.enabled && !o.enabled(save)) return null;
    if(o.onUse) return o.onUse(save);
    const [,hint,sound]=o.lines[o.target];
    if(o.lines.length===2) o.target=1-o.target;
    else o.age=0;
    if(o.apply) animating.add(o);
    return {hint,sound};
  }
  function update(dt) {
    if(dt<=0) return;
    for(const o of animating) {
      if(o.lines.length===2) {
        o.value=MathUtils.damp(o.value,o.target,6.5,dt);
        if(Math.abs(o.value-o.target)<.002) {o.value=o.target;animating.delete(o);}
      } else {
        o.age=Math.min(1,o.age+dt/1.45);
        o.value=Math.sin(o.age*Math.PI)*Math.cos(o.age*2*Math.PI)*Math.exp(-o.age*1.5);
        if(o.age===1) {o.value=0;animating.delete(o);}
      }
      o.apply(o.value);
    }
  }
  return {add,addAction,nearby,use,update,contact:id=>entries.get(id)?.contact};
}
