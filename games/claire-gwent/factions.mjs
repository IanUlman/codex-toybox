// Public definitions. Gameplay state stores only IDs and exhaustion.
export const factions = {
  northern: {
    name: 'Northern Realms', passive: 'Momentum',
    description: 'After winning a non-final round, draw one card if your deck has any left.',
    winDraw: 1, leaders: ['marshal', 'siegemaster', 'magister']
  }
};
export const leaders = {
  marshal: {name:'The Lord Marshal', ability:'Rally the Troops', description:'Clear all weather on both sides.', art:'leader-0.webp'},
  siegemaster: {name:'The Siegemaster', ability:'Overwhelming Firepower', description:'Double friendly non-hero siege strength for this round, including later arrivals. Shares the Command Horn multiplier.', art:'leader-1.webp'},
  magister: {name:'The Court Magister', ability:'Command the Elements', description:'Choose Frost, Fog or Rain from your remaining deck and play it immediately.', art:'leader-2.webp'}
};
export function selectLeader(choice, faction, rng){
  const options=factions[faction].leaders;
  if(choice==='random')return options[Math.floor(rng()*options.length)];
  if(!options.includes(choice))throw Error('Unknown leader');
  return choice;
}
