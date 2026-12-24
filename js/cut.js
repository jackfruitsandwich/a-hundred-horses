// The edit: which shot when. Lengths are shares of the section, every cut is snapped to the nearest beat.
// [share, who, fill from, fill to, tilt from, tilt to, dx, dy]   who = a painted thing (the camera follows it); fill = how much of the frame it takes; 'all' = whole picture, fill = zoom
export const SHOTS = {
  white: [[1.1, 'all', 1.02, 1.22, 0, -3], [1.2, 'pair', .62, .8, -5, 2], [.8, 'feet', .85, 1.0, 6, 9, -.03, -.03], [1.0, 'bird', .75, .95, 8, -5], [.8, 'house', .42, .5, -10, 14], [1.1, 'pair', .7, .55, -7, -12], [1.2, 'all', 1.12, 1.0, 3, 0]],
  blue: [[1, 'all', 1.25, 1.02, 3, 0], [.9, 'head', .85, 1.1, -4, 5], [.9, 'bowArm', .85, 1.05, 6, -6], [1.1, 'fiddler', .95, .8, -3, 4], [.7, 'moon', .8, 1.0, 0, 12], [.8, 'cow', .8, .95, -5, 2], [1, 'fiddler', .85, 1.0, 7, -4], [.8, 'roofs', .9, 1.0, -7, 0], [1.3, 'windowZ', 1.25, 2.6, 0, 0]],
  red: [[.9, 'all', 1.25, 1.03, -6, 0], [.8, 'foot', .30, .36, 7, 3, 0, -.02], [.8, 'rooster', .85, 1.0, -5, 5], [.8, 'faller', .7, .55, -14, 14], [.8, 'walkerHead', .5, .62, 0, 9], [.8, 'drumArm', .5, .62, 8, -4], [.8, 'rider', .8, .95, -8, 6], [1.3, 'walker', .52, .60, 5, -5], [1.0, 'all', 1.2, 1.0, 6, 0]],
  yellow: [[1.0, 'all', 1.3, 1.02, 5, 0], [.9, 'horseHead', .8, 1.05, -6, 4], [.8, 'sleigh', .85, 1.0, -8, 8], [.7, 'herd', .95, 1.1, 3, -5], [.7, 'bells', .55, .75, 10, -10], [1, 'all', 1.18, 1.03, -5, 3], [.7, 'point', .26, .34, 9, -3], [.8, 'herd', 1.1, .9, -4, 6], [.8, 'all', 1.22, 1.08, -7, 0], [1.1, 'horseHead', .7, 1.25, 5, -4]],
  gate: [[.9, 'hub', 1.0, 1.35, 0, 0], [.5, 'p0', .9, 1.0, 0, 6], [.5, 'p1', .9, 1.0, 0, -6], [.5, 'p2', .9, 1.0, 0, 6], [.5, 'p3', .9, 1.0, 0, -6], [.5, 'p4', .9, 1.0, 0, 6], [4.7, 'hub', 2.3, 1.0, 0, 0]],
};
// the walk through the lit window and the green room keep the slow eye they had: [share of the section, x, y, zoom]
export const SLOW = {
  L: { walk2: [[0, .62, .22, 2.6], [.45, .30, .14, 1.5], [1, .10, .08, 1.30]], green: [[0, .10, .08, 1.30], [.22, .02, .02, 1.12], [.45, 0, 0, 1.0], [.68, .06, .02, 1.05], [1, 0, 0, 1.0]] },
  P: { walk2: [[0, .22, .25, 2.7], [.45, .10, .18, 1.55], [1, .04, .13, 1.35]], green: [[0, .04, .13, 1.35], [.22, .01, .08, 1.18], [.45, 0, 0, 1.0], [.68, .02, .05, 1.06], [1, 0, 0, 1.0]] },
};
export const WIND = { door: [.012, .030], name: [.03, .05], white: [.10, .10], blue: [-.10, .16], walk2: [-.01, .02], green: [.006, -.010], red: [.06, -.20], yellow: [-.75, .08], gate: [.04, .07], after: [.006, .014] };
