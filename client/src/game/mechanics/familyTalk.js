import {useGame} from '../../store/game.js';

// Keys into both recorded voice banks and the localized subtitle dictionaries.
const newHome = {
  Mother: {
    Toto: [
      'Toto: Remember our courtyard? I could run all day and never touch a wall.',
      'Mother: Unpack your treasures, boys. Even a small room can hold a memory.'
    ],
    Joel: [
      'Mother: Unpack your treasures, boys. Even a small room can hold a memory.',
      'Joel: Come see what I saved from the garden.',
      'Joel: Put it to your ear. Our old house is still in there.'
    ]
  },
  Father: {
    Toto: [
      'Father: Find me a patch of sea on the fifth floor, and we’ll talk.',
      'Toto: Come on. Let’s look.'
    ],
    Joel: [
      'Joel: Even a boat? A very small one?',
      'Father: Find me a patch of sea on the fifth floor, and we’ll talk.'
    ]
  }
};

const homecoming = {
  Mother: {
    Toto: [
      'Toto: If we let the light out, will the adventure still be here?',
      'Mother: Tell me what the water sounded like. Start there.'
    ],
    Joel: [
      'Mother: Tell me what the water sounded like. Start there.',
      'Joel: The water can go. I remember every wave.'
    ]
  },
  Father: {
    Toto: [
      'Father: Find me a patch of sea on the fifth floor, and we’ll talk.',
      'Toto: Put your hand here. Can you feel it running under the boards?'
    ],
    Joel: [
      'Joel: We should add a picture of our boat.',
      'Father: And a captain who knew the way home.',
      'Joel: And someone to sail with.'
    ]
  }
};

export function createFamilyTalk() {
  let active = null;

  function beginLine() {
    active.index++;
    active.line = active.lines[active.index];
    useGame.setState({line: active.line, hint: ''});
  }

  function cancel() {
    const line = active?.line;
    active = null;
    if (line && useGame.getState().line === line) useGame.setState({line: ''});
  }

  return {
    get active() { return active; },
    start(parent, brother, level) {
      const state = useGame.getState();
      const lines = (level === 0 ? newHome : level === 7 ? homecoming : null)?.[parent]?.[brother];
      if (active || !lines || !state.playing || state.modal || state.save.sailing) return false;
      active = {parent, brother, level, lines, index: -1, line: '', preceding: state.line,
        run: state.runId, step: state.save.step};
      if (!state.line) beginLine();
      return true;
    },
    update(inReach) {
      if (!active) return;
      const state = useGame.getState();
      if (!state.playing || state.runId !== active.run || state.save.level !== active.level ||
          state.save.step !== active.step || ['intro','opening','sequence','departure','cinematic','complete','ending'].includes(state.modal)) {
        // The next story line may also use this recording; the story now owns playback.
        active = null;
        return;
      }
      if (state.save.brother !== active.brother || state.save.sailing || !inReach) { cancel(); return; }
      if (state.modal || globalThis.document?.hidden) return;
      if (state.line) {
        if (state.line !== (active.line || active.preceding)) active = null;
        return;
      }
      // The audio manager clears the caption at the actual end of playback, including its silent fallback.
      if (active.index + 1 < active.lines.length) beginLine();
      else active = null;
    },
    cancel
  };
}
