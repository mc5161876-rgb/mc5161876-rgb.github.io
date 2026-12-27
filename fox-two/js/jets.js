// The jets you can fly. Flight numbers feed flight.js; positions are metres from the centre, forward is -Z.
// hp, gun and missile damage use Battlefield 6's scale, where a jet has 1000 health and a lock-on anti-air missile takes 650.
// gun is damage per round, rpm its rate of fire, heat and cool the seconds to overheat and to recover, flareCd the seconds between flares.
// turnAssist adds radians per second to a committed pull near corner speed.
// post is how far (radians) the nose can swing past the flight path when braking on afterburner; ir widens the range heat seekers lock from.
// bars are the menu's 0-10 ratings for speed, turning, toughness and gun; corner is the measured best-turn band of indicated airspeed in m/s.
export const JETS = {
  raptor: { name: 'F-22 Raptor', tag: 'F-22', role: 'All-rounder', bars: [6, 8, 5, 5], note: 'A good first jet. Tight turns and a mix of short- and long-range missiles suit most fights.', mass: 23000, S: 78, mil: 212e3, ab: 322e3, cd0: .021, wave: 1, g: 9, roll: 1, rate: 1, turnAssist: 0.29,
    hp: 1000, gun: 72, rpm: 1200, heat: 2.8, cool: 2.0, load: { IR: 2, RDR: 2 }, radar: 1, flareCd: 12, post: 1.15, corner: [142, 186], scale: 1, muzzle: [1.35, .75, -3.4], box: [5.2, 1.9, 9.2], rail: [1.6, -1.1, 0] },
  falcon: { name: 'F-16 Falcon', tag: 'F-16', role: 'Quick and fragile', bars: [6, 10, 3, 5], note: 'Rolls and turns fastest. One missile leaves it hanging by a thread. A short cannon burst can finish it.', mass: 12000, S: 46, mil: 118e3, ab: 196e3, cd0: .021, wave: 1, g: 9.6, roll: 1.35, rate: 1.12, turnAssist: 0.36,
    hp: 700, gun: 72, rpm: 1200, heat: 2.6, cool: 2.0, load: { IR: 2, RDR: 1 }, radar: 1, flareCd: 12, post: 0.75, corner: [142, 174], scale: .8, muzzle: [-.85, .45, -3], box: [4, 1.6, 7.1], rail: [4.7, 0, 0] },
  tomcat: { name: 'F-14 Tomcat', tag: 'F-14', role: 'Fast long-range hunter', bars: [10, 5, 6, 5], note: 'Fastest in a straight line, with four long-range radar missiles. Turns wide.', mass: 27000, S: 84, mil: 236e3, ab: 372e3, cd0: .0185, wave: 2, g: 7.6, roll: .72, rate: .9, turnAssist: 0.17, sweep: true,
    hp: 1250, gun: 72, rpm: 1200, heat: 2.8, cool: 2.0, load: { IR: 2, RDR: 4 }, radar: 1.45, lock: .7, flareCd: 10, post: 0.7, corner: [130, 175], scale: 1.05, muzzle: [-.75, -.3, -7], box: [6.4, 1.9, 9.4], rail: [2.9, -.7, 0] },
  warthog: { name: 'A-10 Warthog', tag: 'A-10', role: 'Slow and very tough', bars: [2, 3, 10, 9], note: 'Survives two missiles and hits hardest with its cannon. Needs room to turn. Heat seekers only.', mass: 14500, S: 58, mil: 118e3, ab: 134e3, cd0: .036, wave: 3.2, g: 6.6, roll: .75, rate: .95, turnAssist: 0.075,
    hp: 1350, gun: 108, rpm: 1200, heat: 3.4, cool: 2.4, load: { IR: 2, RDR: 0 }, radar: 1, flareCd: 10, post: 0.46, corner: [114, 142], scale: .95, muzzle: [-.05, -.65, -9], box: [6.4, 1.7, 8.2], rail: [5.6, -.9, 0] },
  felon: { name: 'Su-57 Felon', tag: 'Su-57', role: 'Agile but runs hot', bars: [6, 9, 4, 5], note: 'Turns harder than the F-22 and whips its nose around on the brakes, but heat seekers lock it from further away and its flares take longest to come back.', mass: 25000, S: 90, mil: 232e3, ab: 372e3, cd0: .021, wave: 1.1, g: 9.4, roll: 1.12, rate: 1.1, turnAssist: 0.35,
    hp: 850, gun: 72, rpm: 1200, heat: 2.6, cool: 2.0, load: { IR: 2, RDR: 2 }, radar: 1, ir: 1.3, flareCd: 16, post: 1.3, corner: [142, 187], scale: 1.05, muzzle: [1.15, .5, -5], box: [5.4, 1.8, 10.6], rail: [1.7, -1, 0] },
};
export const TYPES = Object.keys(JETS);
export const defaultMatch = () => ({ mode: 'ffa', bots: 3, skill: 1, limit: 15, round: 1, over: 0, win: '' });
