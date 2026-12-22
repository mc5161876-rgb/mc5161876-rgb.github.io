// The jets you can fly. Flight numbers feed flight.js; positions are metres from the centre, forward is -Z.
// hp is toughness relative to the F-22: damage taken is scaled by 100 / hp, so every hull still reads 0 to 100%.
// bars are the menu's 0-10 ratings for speed, turning, toughness and gun; corner is the measured best-turn speed band in m/s.
export const JETS = {
  raptor: { name: 'F-22 Raptor', tag: 'F-22', role: 'All-rounder', bars: [6, 8, 5, 5], note: 'Good at everything, best at nothing.', mass: 23000, S: 78, mil: 212e3, ab: 322e3, cd0: .021, wave: 1, g: 9, roll: 1, rate: 1,
    hp: 100, gun: 6, heat: 3.4, cool: 2.4, load: { IR: 4, RDR: 2 }, radar: 1, flares: 3, corner: [155, 205], scale: 1, muzzle: [1.35, .75, -3.4], box: [5.2, 1.9, 9.2], rail: [1.6, -1.1, 0] },
  falcon: { name: 'F-16 Falcon', tag: 'F-16', role: 'Quick and fragile', bars: [6, 10, 3, 5], note: 'Rolls and turns fastest. One close missile or a dozen cannon hits and it is gone.', mass: 12000, S: 46, mil: 118e3, ab: 196e3, cd0: .021, wave: 1, g: 9.6, roll: 1.35, rate: 1.12,
    hp: 70, gun: 6, heat: 3.0, cool: 2.4, load: { IR: 4, RDR: 1 }, radar: 1, flares: 3, corner: [155, 190], scale: .8, muzzle: [-.85, .45, -3], box: [4, 1.6, 7.1], rail: [4.7, 0, 0] },
  tomcat: { name: 'F-14 Tomcat', tag: 'F-14', role: 'Fast long-range hunter', bars: [10, 5, 6, 5], note: 'Fastest in a straight line, with four long-range radar missiles. Turns wide.', mass: 27000, S: 84, mil: 236e3, ab: 372e3, cd0: .0185, wave: 2, g: 7.6, roll: .72, rate: .9, sweep: true,
    hp: 115, gun: 6, heat: 3.4, cool: 2.4, load: { IR: 3, RDR: 4 }, radar: 1.45, lock: .7, flares: 3, corner: [145, 190], scale: 1.05, muzzle: [-.75, -.3, -7], box: [6.4, 1.9, 9.4], rail: [2.9, -.7, 0] },
  warthog: { name: 'A-10 Warthog', tag: 'A-10', role: 'Slow and very tough', bars: [2, 7, 10, 9], note: 'Takes half again as much punishment and its huge gun hits hardest. Barely has an afterburner.', mass: 14500, S: 58, mil: 118e3, ab: 134e3, cd0: .036, wave: 3.2, g: 6.6, roll: .75, rate: .95,
    hp: 150, gun: 10, heat: 4.2, cool: 3, load: { IR: 3, RDR: 0 }, radar: 1, flares: 4, corner: [120, 155], scale: .95, muzzle: [-.05, -.65, -9], box: [6.4, 1.7, 8.2], rail: [5.6, -.9, 0] },
  felon: { name: 'Su-57 Felon', tag: 'Su-57', role: 'Agile but runs hot', bars: [6, 9, 4, 5], note: 'Turns harder than the F-22 and keeps up with it, but heat seekers spot it from further away and it has only two flares.', mass: 25000, S: 90, mil: 232e3, ab: 372e3, cd0: .021, wave: 1.1, g: 9.4, roll: 1.12, rate: 1.1,
    hp: 85, gun: 6, heat: 2.8, cool: 2.4, load: { IR: 4, RDR: 2 }, radar: 1, ir: 1.3, flares: 2, corner: [150, 200], scale: 1.05, muzzle: [1.15, .5, -5], box: [5.4, 1.8, 10.6], rail: [1.7, -1, 0] },
};
export const TYPES = Object.keys(JETS);
