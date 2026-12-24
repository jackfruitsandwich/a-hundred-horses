// Every word of the evening. Change freely; nothing else depends on the wording.
//
// t: [in, out]  seconds into the piece, or a moment in the music: 'resolve+0.2', 'end-3'
// L / P:        [x, y, width, align]  place on the wide / the tall picture (1 = picture height, 0,0 = middle, y down)
// text:         \n starts a new line
// ink:          dark (on white and yellow), chalk (on blue, green, red)

export const LINES = [
  { cue: 'white', t: [3, 15.2], ink: 'dark', text: 'First there is only noise.', L: [.02, -.13, .8, 'left'], P: [-.225, -.17, .40, 'left'] },
  { cue: 'white', t: [19.5, 'fall+2'], ink: 'dark', text: 'Then two friends walk into it.', L: [.04, .02, .52, 'left'], P: [-.225, -.13, .30, 'left'] },

  { cue: 'blue', t: [3.5, 17], ink: 'chalk', text: 'A town at night. Everyone is asleep but one.', L: [.25, -.12, .46, 'left'], P: [-.235, -.335, .37, 'left'] },
  { cue: 'blue', t: ['coda+1.5', 'final-4'], ink: 'chalk', text: 'Behind that window,\nsomeone is finishing a proof.', L: [.25, -.12, .5, 'left'], P: [-.15, .0, .42, 'left'] },

  { cue: 'green', t: [3.5, 14], ink: 'chalk', text: 'He draws maps of places nobody can visit.', L: [-.14, .30, .56, 'left'], P: [-.235, .345, .46, 'left'] },
  { cue: 'green', t: ['settle+1.5', 'minor'], ink: 'chalk', text: 'The goat has read it twice and found no gap.', L: [-.14, .30, .56, 'left'], P: [-.235, .345, .46, 'left'] },
  { cue: 'green', t: ['resolve+0.1', 'final+3'], ink: 'chalk', big: true, text: 'It holds.', L: [-.14, .29, .6, 'left'], P: [-.235, .35, .46, 'left'] },

  { cue: 'red', t: ['verse', 11.7], ink: 'chalk', text: 'There is a rope to the other side.', L: [-.36, .262, .9, 'left'], P: [.012, .062, .25, 'left'] },
  { cue: 'red', t: [12.3, 21.4], ink: 'chalk', text: 'They speak his language there, with an accent.', L: [-.36, .262, .9, 'left'], P: [.012, .062, .25, 'left'] },
  { cue: 'red', t: ['presto', 35.4], ink: 'chalk', text: 'Distance is called meaning.', L: [-.36, .262, .9, 'left'], P: [.012, .062, .25, 'left'] },
  { cue: 'red', t: [35.9, 44.3], ink: 'chalk', text: 'Descent is called learning.', L: [-.36, .262, .9, 'left'], P: [.012, .062, .25, 'left'] },
  { cue: 'red', t: [44.8, 'final-1'], ink: 'chalk', text: 'Transport is called imagination.', L: [-.36, .262, .9, 'left'], P: [.012, .062, .25, 'left'] },

  { cue: 'yellow', t: [2, 20], ink: 'dark', text: 'The horse is named Hopper, after a woman who took her doctorate in mathematics and then crossed over.', L: [-.69, .215, .74, 'left'], P: [.035, .105, .235, 'left'] },
  { cue: 'yellow', t: ['octaves', 'leap-0.4'], ink: 'dark', text: 'The data sheet says H100. We counted a hundred horses.', L: [-.69, .23, .62, 'left'], P: [.0, .165, .265, 'left'] },

  { cue: 'after', t: [3.6, 12.5], ink: 'chalk', text: 'Nothing was added.\nNothing was taken away.\nEverything only moved.', L: [.235, -.11, .52, 'left'], P: [-.23, .20, .46, 'left'] },
];

// The note at the end. These are Jack's words.
export const LETTER = {
  lines: [
    'merry christmas',
    'youre finishing your math phd, you want to go into ai, and youre an artist.',
    'i think youd benefit greatly from access to this much of this kind of gpu.',
    'bring your laptop, well set it up',
  ],
  sign: 'jack',
};
