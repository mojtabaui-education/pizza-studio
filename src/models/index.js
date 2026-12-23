// Every model of the studio, made in code. The shape of what this returns is the "Models" section of WORLD.md.
//
//   dough.js     ball, dough.{classic,thin,stuffed}      sauce.js     sauce.{tomato,alfredo}
//   cheese.js    cheese.{mozzarella,four}                toppings.js  the five toppings
//   cuts.js      slice lines                             oven.js      the oven
//   tools.js     peel, cutter                            box.js       the box, its name and stamp
//
// How the layers stack (all in the dough's own space, y up):
//   sauce.object at y = dough.top, scaled in x/z by dough.inner
//   cheese.melt.object and the shreds at y = dough.top + sauce.height, same scale
//   toppings at y = dough.top + sauce.height + cheese.height
import { createDough } from './dough.js';
import { createSauce } from './sauce.js';
import { createCheese } from './cheese.js';
import { createToppings } from './toppings.js';
import { createCuts } from './cuts.js';
import { createOven } from './oven.js';
import { createPeel, createCutter } from './tools.js';
import { createBox } from './box.js';

export function createModels() {
  const { ball, dough } = createDough();
  const oven = createOven();
  oven.setDoor(1);
  oven.setGlow(0);
  const cuts = createCuts();
  cuts.set(0);
  return {
    ball, dough,
    sauce: createSauce(),
    cheese: createCheese(),
    toppings: createToppings(),
    cuts, oven,
    peel: createPeel(),
    cutter: createCutter(),
    box: createBox(),
  };
}
