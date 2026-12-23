// The squad. Heads are made of things found on a workbench.
export const WOODS = {
  maple: ['#efd0a0', '#c79a62'], birch: ['#f3e2c0', '#d0b183'], beech: ['#e2b683', '#b98350'], oak: ['#d3a268', '#9a6a38'],
  cherry: ['#c98a58', '#94542f'], walnut: ['#8d5d3c', '#523320'], wenge: ['#64442f', '#36241a'], ash: ['#e6cfa6', '#b3936a'],
};
export const TEAMS = {
  spruce: { name: 'Spruce', color: '#1f62b8', deep: '#143f7c', trim: '#f6ead0', shorts: '#f3e6ca', shortsTrim: '#1f62b8', socks: '#1f62b8', style: 'hoop', cast: ['acorn', 'twine', 'bristle', 'nutshell'] },
  cherry: { name: 'Cherry', color: '#cf332a', deep: '#8c1d1b', trim: '#f8e8c8', shorts: '#33293a', shortsTrim: '#f8e8c8', socks: '#cf332a', style: 'sash', cast: ['shaver', 'bobbin', 'button', 'thimble'] },
};
/** Borrowed shirts for the cup. */
Object.assign(TEAMS, {
  pine: { name: 'Pine', color: '#2f8048', deep: '#174a2a', trim: '#f6ead0', shorts: '#f3e6ca', shortsTrim: '#2f8048', socks: '#2f8048', style: 'sash' },
  walnut: { name: 'Walnut', color: '#e08a1e', deep: '#8a4a10', trim: '#fff1d2', shorts: '#4a2f22', shortsTrim: '#e08a1e', socks: '#4a2f22', style: 'hoop' },
  ebony: { name: 'Ebony', color: '#3a2f42', deep: '#17121c', trim: '#ecbd4a', shorts: '#241c2a', shortsTrim: '#ecbd4a', socks: '#ecbd4a', style: 'sash' },
});
// speed / kick / touch / strength scale the physics: top speed, foot speed, ball control, push and mass
export const CAST = {
  acorn: { name: 'Acorn', num: 7, wood: 'beech', boots: '#f0b429', speed: 1.07, kick: 0.98, touch: 1.02, strength: 0.94 },
  twine: { name: 'Twine', num: 10, wood: 'birch', boots: '#e8553c', speed: 1.0, kick: 1.0, touch: 1.12, strength: 0.94, freckles: true },
  bristle: { name: 'Bristle', num: 4, wood: 'walnut', boots: '#f6ead0', speed: 0.97, kick: 1.08, touch: 0.95, strength: 1.12 },
  nutshell: { name: 'Nutshell', num: 1, wood: 'oak', boots: '#4a3428', speed: 1, kick: 1, touch: 1, strength: 1.05, keeper: true, shirt: '#e9a820', shirtDeep: '#a8700f', gloves: '#f6ead0' },
  shaver: { name: 'Curly', num: 9, wood: 'maple', boots: '#2f7f86', speed: 1.02, kick: 1.05, touch: 1.02, strength: 0.98, freckles: true },
  bobbin: { name: 'Bobbin', num: 8, wood: 'cherry', boots: '#f0b429', speed: 1.0, kick: 0.98, touch: 1.1, strength: 0.96 },
  button: { name: 'Button', num: 5, wood: 'wenge', boots: '#f8e8c8', speed: 1.0, kick: 1.04, touch: 0.97, strength: 1.08 },
  thimble: { name: 'Thimble', num: 1, wood: 'ash', boots: '#33293a', speed: 1, kick: 1, touch: 1, strength: 1.05, keeper: true, shirt: '#8a62b4', shirtDeep: '#553a78', gloves: '#f8e8c8' },
};
