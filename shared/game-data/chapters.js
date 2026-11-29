const task = (target, verb, line, extra = {}) => ({
  target,
  verb,
  line,
  ...extra
});
export const landmarks = {
  photo: {
    x: -3.15,
    z: 2.75,
    name: 'Family photograph'
  },
  door: {
    x: -3.7,
    z: 0,
    name: 'Bedroom door'
  },
  shell: {
    x: -7.35,
    z: -2.51,
    name: 'Garden shell'
  },
  kitchen: {
    x: 7.45,
    z: 2.6,
    name: 'Kitchen dresser'
  },
  switch: {
    x: 1.4,
    z: -4.55,
    name: 'Brass light switch'
  },
  lantern: {
    x: 3.1,
    z: 2.75,
    name: 'Lantern'
  },
  book: {
    x: -2.65,
    z: -1.55,
    name: 'Floating atlas'
  },
  boat: {
    x: 0,
    z: 1.75,
    name: 'Little boat'
  },
  window: {
    x: -1.3,
    z: -4.35,
    name: 'Balcony window'
  },
  passage: {
    x: 7.45,
    z: -2.85,
    name: 'Hidden alcove'
  },
  compass: {
    x: -7.75,
    z: 3.28,
    name: 'Compass'
  },
  star: {
    x: 7.49,
    z: -4.58,
    name: 'Sextant'
  },
  bed: {
    x: -6.70,
    z: -3.32,
    name: 'Memory box'
  }
};
export const chapters = [{
  title: 'A New Home',
  intro: 'The courtyard is a hundred streets away. Joel has brought a little piece of it to Madrid.',
  speaker: 'Mother',
  line: 'Unpack your treasures, boys. Even a small room can hold a memory.',
  treasure: 'Garden shell',
  tasks: [task('photo', 'Look at the family photograph', 'Toto: Remember our courtyard? I could run all day and never touch a wall.'), task('door', 'Open the bedroom door', 'Joel: Come see what I saved from the garden.'), task('shell', 'Find Joel’s garden shell', 'Joel: Put it to your ear. Our old house is still in there.', {
    collect: true
  }), task('kitchen', 'Explore the kitchen', 'Father: A boat? Where would we put the sea? We are off to the cinema.', {scene:'departure'}), task('switch', 'Inspect the brass switch', 'Toto: This switch is warm. Listen, Joel. It sounds like rain.')]
}, {
  title: 'The First Discovery',
  intro: 'When the cinema lights go down, a different light comes on at home.',
  speaker: 'Joel',
  line: 'Go on, Toto. Just one little click.',
  treasure: 'Lantern ember',
  tasks: [task('switch', 'Turn on the light', 'Joel: It spilled! Quick, turn it up. I want to see where it goes.', {
    light: 1
  }), task('switch', 'Raise the light to three drops', 'Toto: The chairs are lifting off the floor.', {
    minLight: 3
  }), task('lantern', 'Catch the lantern ember', 'Joel: A pocketful of sunset.', {
    collect: true
  }), task('switch', 'Lower the light to one drop', 'Toto: Look. We can give the room its floor back.', {
    maxLight: 1
  })]
}, {
  title: 'The Golden Flood',
  intro: 'A glowing tide carries the brothers’ belongings across the room.',
  speaker: 'Toto',
  line: 'Our atlas is afloat. Let’s catch it before it sails out of sight.',
  treasure: 'Watermarked atlas',
  tasks: [task('switch', 'Raise the tide to three drops', 'Joel: The atlas! There by the settee.', {
    minLight: 3
  }), task('book', 'Rescue the floating atlas', 'Toto: Someone drew a boat in the margin.', {
    collect: true
  }), task('kitchen', 'Dry the atlas on the dresser', 'Joel: That drawing looks just like the hull under our sheets.')]
}, {
  title: 'The Little Boat',
  intro: 'A little wooden hull waits in the shallows. Beyond the sofa lies open water.',
  speaker: 'Joel',
  line: 'Permission to come aboard, Captain?',
  treasure: 'Brass oarlock',
  tasks: [task('boat', 'Board the little boat', 'Toto: Watch the bow. We’re going round the settee.', {
    board: true
  }), task('window', 'Sail to the balcony window', 'Joel: Port side! There’s a brass ring in the water.', {
    sailing: true
  }), task('lantern', 'Sail to the lantern buoy', 'Toto: The missing oarlock. She’ll row straight now.', {
    collect: true,
    sailing: true
  })]
}, {
  title: 'The Underwater Apartment',
  intro: 'The water turns green. A school of fish slips behind the kitchen walls.',
  speaker: 'Joel',
  line: 'They know a way through. Let me lead.',
  treasure: 'Golden scale',
  tasks: [task('kitchen', 'Follow the fish into the kitchen', 'Joel: There’s a loose panel behind the dresser.'), task('passage', 'Open the hidden alcove as Joel', 'Joel: I fit! There’s something golden in here.', {
    brother: 'Joel'
  }), task('star', 'Gather a golden scale', 'Toto: The light shines right through it.', {
    collect: true
  })]
}, {
  title: 'The Great Expedition',
  intro: 'Ordinary rooms acquire a north star, a horizon and a secret destination.',
  speaker: 'Toto',
  line: 'A captain needs two things. A direction and someone to share it with.',
  treasure: 'Pocket compass',
  tasks: [task('compass', 'Recover the pocket compass', 'Joel: North points to the long window.', {
    collect: true
  }), task('window', 'Follow the compass north', 'Toto: The star is east, over the kitchen.'), task('star', 'Take a bearing with the sextant', 'Joel: The two little stars line up with our old room.')]
}, {
  title: 'The Night of Light',
  intro: 'Night falls over Madrid. A last great wave gathers at the switch.',
  speaker: 'Joel',
  line: 'Leave one lamp burning, so we can always find our way home.',
  treasure: 'Evening star',
  tasks: [task('switch', 'Raise the light to four drops', 'Toto: The whole city is shining on our ceiling.', {
    minLight: 4
  }), task('boat', 'Board for the night voyage', 'Joel: Steady now. The star is at the window.', {
    board: true
  }), task('window', 'Catch the evening star by boat', 'Toto: For the memory box.', {
    collect: true,
    sailing: true
  })]
}, {
  title: 'The Golden Memory',
  intro: 'When morning returns, the greatest sea in Madrid fits inside a wooden box.',
  speaker: 'Toto',
  line: 'If we let the light out, will the adventure still be here?',
  treasure: 'Brothers’ keepsake',
  tasks: [task('switch', 'Drain the tide to one drop', 'Joel: The water can go. I remember every wave.', {
    maxLight: 1
  }), task('photo', 'Return to the family photograph', 'Mother: Tell us everything. Start with the click.'), task('bed', 'Seal the brothers’ memory box', 'Joel: Tomorrow, let’s sail a little farther.', {
    collect: true
  })]
}];
export const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];


const departureStep=chapters[0].tasks.findIndex(task=>task.scene==='departure');

export function canReplayDeparture(save) {
  return save.level>0 || save.step>departureStep || save.completed.includes(0);
}

export function parentsAtHome(save) {
  return save.level===7 || (save.level===0 && save.step<=departureStep);
}
