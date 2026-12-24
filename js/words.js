// Every word of the show. Change freely; nothing else depends on the wording.
// at: [in, out] as shares of the section (0 = its first beat, 1 = its last), or a moment in the music: ['arrive', 1.5] = from the arrival, for 1.5 s
export const LINES = [
  { in: 'white', at: [0, .27], text: 'first, noise.' },
  { in: 'white', at: [.33, .80], text: 'then two friends.' },

  { in: 'blue', at: [.05, .42], text: 'a whole town asleep.' },
  { in: 'blue', at: [.50, .84], text: 'except one window.' },

  // the green room keeps its own quiet lettering; L / P: [x, y, width] on the wide / tall picture (1 = picture height, 0,0 = middle, y down)
  { in: 'green', at: [.05, .40], text: 'He draws maps of places nobody can visit.', quiet: true, L: [-.14, .30, .56], P: [-.235, .345, .46] },
  { in: 'green', at: [.46, .84], text: 'The goat has read it twice and found no gap.', quiet: true, L: [-.14, .30, .56], P: [-.235, .345, .46] },
  { in: 'green', at: ['arrive', 1.5], text: 'It holds.', quiet: true, big: true, L: [-.14, .29, .6], P: [-.235, .35, .46] },

  { in: 'red', at: [.02, .22], text: 'there is a rope to the other side.' },
  { in: 'red', at: [.25, .50], text: 'over there, distance is called meaning.' },
  { in: 'red', at: [.53, .73], text: 'descent is called learning.' },
  { in: 'red', at: [.76, .99], text: 'transport is called imagination.' },

  { in: 'yellow', at: [.0, .23], text: 'the horse is named Hopper,' },
  { in: 'yellow', at: [.25, .56], text: 'after a woman who took her doctorate in mathematics' },
  { in: 'yellow', at: [.58, .76], text: 'and then crossed over.' },
  { in: 'yellow', at: [.79, 1.04], text: 'you know her as' },

  { in: 'gate', at: [.40, .78], text: 'and she’s waiting for you.' },
];

// The note at the end. These are Jack's words. {name} comes from the link.
export const LETTER = {
  lines: [
    'merry christmas {name}',
    'youre finishing your math phd, you want to go into ai, and youre an artist.',
    'i think youd benefit greatly from access to this much of this kind of gpu.',
    'bring your laptop, well set it up',
  ],
  sign: 'jack',
};
