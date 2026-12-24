// Mechanical values are SI: density kg/m2, stretch and shear N/m, bend N m, thick m.
// look: colour, roughness, sheen, weave scale and strength, opacity.
export const FABRICS = {
  cotton:  { name: 'Cotton poplin', density: .13, stretch: 900, shear: 60, bend: 9e-6, thick: .0012, mu: .35, look: { rough: .85, sheen: .15, weave: 'plain', depth: .35 } },
  linen:   { name: 'Linen', density: .19, stretch: 1100, shear: 45, bend: 2.2e-5, thick: .0014, mu: .4, look: { rough: .92, sheen: .1, weave: 'slub', depth: .7 } },
  jersey:  { name: 'Jersey', density: .18, stretch: 130, shear: 60, bend: 4e-6, thick: .0014, mu: .45, look: { rough: .9, sheen: .25, weave: 'knit', depth: .3 } },
  silk:    { name: 'Silk charmeuse', density: .085, stretch: 700, shear: 14, bend: 1.4e-6, thick: .0008, mu: .18, look: { rough: .34, sheen: .5, weave: 'none', depth: 0, gloss: 1 } },
  chiffon: { name: 'Chiffon', density: .045, stretch: 500, shear: 10, bend: 6e-7, thick: .0007, mu: .2, look: { rough: .8, sheen: .2, weave: 'plain', depth: .15, alpha: .52 } },
  satin:   { name: 'Heavy satin', density: .24, stretch: 1200, shear: 40, bend: 2.4e-5, thick: .0014, mu: .22, look: { rough: .3, sheen: .4, weave: 'none', depth: 0, gloss: 1 } },
  wool:    { name: 'Wool suiting', density: .27, stretch: 700, shear: 45, bend: 2.8e-5, thick: .002, mu: .45, look: { rough: .95, sheen: .5, weave: 'twill', depth: .4 } },
  fleece:  { name: 'Sweatshirt fleece', density: .3, stretch: 260, shear: 90, bend: 3.2e-5, thick: .003, mu: .5, look: { rough: .97, sheen: .45, weave: 'knit', depth: .35 } },
  denim:   { name: 'Denim', density: .4, stretch: 2000, shear: 220, bend: 9e-5, thick: .002, mu: .45, look: { rough: .88, sheen: .1, weave: 'twill', depth: .8 } },
  melton:  { name: 'Coat melton', density: .5, stretch: 900, shear: 160, bend: 1.3e-4, thick: .0035, mu: .5, look: { rough: 1, sheen: .7, weave: 'felt', depth: .4 } },
  leather: { name: 'Leather', density: .6, stretch: 2500, shear: 900, bend: 2.6e-4, thick: .0022, mu: .5, look: { rough: .48, sheen: 0, weave: 'grain', depth: .6 } },
};
